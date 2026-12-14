import assert from "node:assert/strict";
import { test } from "node:test";
import { PDFDocument } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { persistApplication, accessibleDocument } from "@/lib/experience/store";
import { windowFor, publicStatus } from "@/lib/experience/intake";
import {
  amounts,
  sections,
  documents,
  streams,
  type Stream,
  type Answers,
} from "@/lib/experience/applications";

function fixture(s: Stream) {
  const answers: Answers = {
    name: "Fictional applicant",
    email: "test@example.org",
    months: "4",
    start: "2027-01-01",
    end: s === "short-term" ? "2027-01-31" : "2027-04-30",
    travel: "Yes",
    VehicleRental: "256.25",
    housing: "No",
    mobility: "Yes",
    destination: "Within Canada",
  };
  for (const f of sections(s, answers, false).flatMap((g) => g.fields)) {
    if (f.optional || answers[f.id]) continue;
    answers[f.id] =
      f.options?.[0] ??
      (f.type === "check" ? "yes" : f.type === "email" ? f.id + "@example.org" : "Synthetic");
  }
  return answers;
}

test("isolated PostgreSQL: closed, draft, authorization, files, stale writes, submit lock and closure", async () => {
  assert.match(
    process.env.DATABASE_URL ?? "",
    /^postgresql:\/\/\w+@localhost:59438\/exp_test\?host=\/tmp\/bhn-exp-test\.[a-zA-Z0-9]+$/,
  );
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  const cycle = "new-test-" + Date.now();
  process.env.BHN_EXPERIENCE_WINDOWS = JSON.stringify(
    Object.fromEntries(
      streams.map((s) => [
        s,
        {
          cycle,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 60000).toISOString(),
        },
      ]),
    ),
  );
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const bytes = await pdf.save();
  pdf.addPage();
  pdf.addPage();
  const longCV = await pdf.save();
  for (const s of streams) {
    const key = windowFor(s)!.key;
    const owner = "applicant-" + cycle;
    const answers = fixture(s);
    const form = (revision: number, action = "save", a = answers) => {
      const data = new FormData();
      data.set("metadata", JSON.stringify({ cycle, revision, answers: a, action, remove: [] }));
      return data;
    };
    const save = (data: FormData) => persistApplication(s, owner, data);
    await assert.rejects(save(form(0)), /closed/);
    await prisma.platformSetting.create({ data: { key, value: "open" } });
    assert.equal((await publicStatus()).streams[s].open, true);
    const slot = documents(s, answers)[0].slot;
    const bad = form(0);
    bad.set(slot, new File(["not a pdf"], "fake.pdf", { type: "application/pdf" }));
    await assert.rejects(save(bad), /unencrypted/);
    const draft = form(0);
    for (const d of documents(s, answers))
      draft.set(d.slot, new File([new Uint8Array(bytes)], "signed.pdf", { type: "application/pdf" }));
    if (s === "long-term") {
      const cv = form(0);
      cv.set("cv", new File([new Uint8Array(longCV)], "cv.pdf", { type: "application/pdf" }));
      await assert.rejects(save(cv), /two pages/);
    }
    if (s === "short-term") {
      const restricted = form(0, "save", { ...answers, destination: "International" });
      restricted.set(slot, draft.get(slot)!);
      await assert.rejects(save(restricted), /Protected B/);
    }
    const saved = await save(draft);
    assert.equal(saved.status, "draft");
    const loaded = await prisma.experienceApplication.findUniqueOrThrow({ where: { id: saved.id } });
    assert.equal((loaded.answers as Answers).VehicleRental, "256.25");
    assert.equal(amounts(s, loaded.answers as Answers).travel, 256.25);
    assert.equal(await accessibleDocument(saved.id, slot, "other", false), null);
    assert.equal(await accessibleDocument(saved.id, slot, "staff", true), null);
    assert.deepEqual((await accessibleDocument(saved.id, slot, owner, false))?.content, bytes);
    await assert.rejects(save(form(0)), /changed/);
    await assert.rejects(save(form(1, "submit", { ...answers, signed: "" })), /Required/);
    const result = await save(form(1, "submit"));
    assert.equal(result.status, "submitted");
    assert.ok(await accessibleDocument(saved.id, slot, "staff", true));
    assert.equal(await accessibleDocument(saved.id, slot, "other", false), null);
    await assert.rejects(save(form(2)), /changed/);
    await prisma.platformSetting.update({ where: { key }, data: { value: "closed" } });
    await assert.rejects(save(form(2)), /closed/);
  }
  await prisma.$disconnect();
});
