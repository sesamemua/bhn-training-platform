import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/experience-applications/access/route";
import { mailboxCookie } from "@/lib/experience/mailbox";
import { randomBytes } from "node:crypto";
import { issueLink, redeem, mailbox, type Mail } from "@/lib/experience/mailbox";
import { signingOperation, signingView, type Operation } from "@/lib/experience/signing";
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
  Object.assign(process.env, { NODE_ENV: "test" });
  process.env.BHN_EXPERIENCE_DELIVERY = "fixture";
  process.env.BHN_EXPERIENCE_MAIL_SECRET = randomBytes(32).toString("hex");
  process.env.BHN_EXPERIENCE_WINDOWS = JSON.stringify(
    Object.fromEntries(
      streams.map((s) => [
        s,
        {
          cycle,
          startsAt: new Date(Date.now() - 60000).toISOString(),
          endsAt: new Date(Date.now() + 600000).toISOString(),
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
  const before = await prisma.user.count();
  for (const s of streams) {
    const key = windowFor(s)!.key;
    const ip = "fixture-" + cycle + s;
    const answers = fixture(s);
    for (const field of ["email", "homeEmail", "hostEmail"])
      answers[field] = field.toLowerCase() + "-" + cycle + "-" + s + "@example.org";
    const messages = new Map<string, string>();
    const send: Mail = async (to, subject, text) => {
      messages.set(to, text);
    };
    const token = (to: string) => messages.get(to)!.split("#")[1].split("\n")[0];
    const code = (to: string) => messages.get(to)!.match(/code is (\d{8})/)![1];
    await assert.rejects(issueLink(s, cycle, answers.email, "Test", ip, send), /closed/);
    await prisma.platformSetting.create({ data: { key, value: "open" } });
    assert.equal((await publicStatus()).streams[s].open, true);
    await issueLink(s, cycle, answers.email, "Test", ip, send);
    const link = token(answers.email);
    await assert.rejects(issueLink(s, cycle, answers.email, "Test", ip, send), /wait/);
    const landing = GET();
    assert.equal(landing.headers.get("referrer-policy"), "no-referrer");
    assert.match(landing.headers.get("content-security-policy")!, /default-src 'none'/);
    assert.doesNotMatch(await landing.text(), /analytics|googletag|<script src/);
    const body = JSON.stringify({ kind: "redeem", token: link });
    const origin = "https://portal.example.org";
    const req = (source: string) =>
      new NextRequest(origin + "/api/experience-applications/access", {
        method: "POST",
        body,
        headers: {
          origin: source,
          "X-BHN-Application": "v7",
          "Content-Type": "application/json",
          "Content-Length": String(body.length),
        },
      });
    assert.equal((await POST(req("https://elsewhere.example.org"))).status, 403);
    const redeemed = await POST(req(origin));
    assert.deepEqual(await redeemed.json(), { path: "/apply/experience/" + s });
    const cookie = redeemed.cookies.get(mailboxCookie(s))!;
    assert.ok(cookie.httpOnly && cookie.secure && cookie.sameSite === "strict");
    const session = cookie.value;
    await assert.rejects(redeem(link), /expired/);
    assert.equal(await mailbox(s, link), null);
    assert.equal(await mailbox(s === "short-term" ? "long-term" : "short-term", session), null);
    const form = (revision: number, action = "save", a = answers) => {
      const data = new FormData();
      data.set("metadata", JSON.stringify({ cycle, revision, answers: a, action, remove: [] }));
      return data;
    };
    const save = (data: FormData) => persistApplication(s, session, data);
    await assert.rejects(
      save(form(0, "save", { ...answers, email: "substitution@example.org" })),
      /another mailbox/,
    );
    const slot = documents(s, answers)[0]?.slot;
    const draft = form(0);
    for (const d of documents(s, answers))
      draft.set(d.slot, new File([new Uint8Array(bytes)], "letter.pdf", { type: "application/pdf" }));
    if (slot) {
      const bad = form(0);
      bad.set(slot, new File(["fake"], "test.pdf", { type: "application/pdf" }));
      await assert.rejects(save(bad), /unencrypted/);
      const forbidden = form(0, "save", { ...answers, destination: "International", securityRisk: "Yes" });
      forbidden.set(slot, draft.get(slot)!);
      await assert.rejects(save(forbidden), /Protected B/);
    }
    if (s === "long-term") {
      const cv = form(0);
      cv.set("cv", new File([new Uint8Array(longCV)], "cv.pdf", { type: "application/pdf" }));
      await assert.rejects(save(cv), /two pages/);
    }
    const saved = await save(draft);
    const app = await prisma.experienceApplication.findUniqueOrThrow({ where: { id: saved.id } });
    assert.equal((app.answers as Answers).email, answers.email);
    assert.equal(amounts(s, app.answers as Answers).travel, 256.25);
    await assert.rejects(save(form(0)), /changed/);
    await assert.rejects(save(form(1, "submit")), /fields/);
    if (slot) {
      assert.equal(await accessibleDocument(app.id, slot, undefined, true), null);
      assert.deepEqual((await accessibleDocument(app.id, slot, session, false))?.content, bytes);
      await assert.rejects(save(form(1, "prepare", { ...answers, homeEmail: answers.email })), /different/);
    }
    await save(form(1, "prepare"));
    const task = (
      who: string,
      view: { revision: number; digest: string },
      kind: Operation["kind"],
      extra: Partial<Operation> = {},
    ) => signingOperation(s, who, { kind, revision: view.revision, digest: view.digest, ...extra }, ip, send);
    const sign = (who: string, view: Awaited<ReturnType<typeof signingView>>, otp: string) =>
      task(who, view, "sign", { code: otp, intent: true, printed: view.name });
    let view = await signingView(s, session);
    await assert.rejects(task(session, view, "submit"), /required/);
    await assert.rejects(sign(session, view, "11111111"), /intent/);
    await task(session, view, "code");
    const firstCode = code(answers.email);
    if (s === "mobility") {
      const where = { email: answers.email };
      await prisma.experiencePass.updateMany({ where, data: { codeUntil: new Date(0) } });
      await assert.rejects(sign(session, view, firstCode), /current signing code/);
      await prisma.experiencePass.updateMany({ where, data: { codeUntil: new Date(Date.now() + 60000) } });
      for (let i = 0; i < 5; i++) await assert.rejects(sign(session, view, "not-the-code"), /Incorrect/);
      await assert.rejects(sign(session, view, firstCode), /current signing code/);
      await prisma.experiencePass.updateMany({ where, data: { attempts: 0 } });
    }
    await assert.rejects(task(session, view, "code"), /minute/);
    await assert.rejects(task(session, view, "sign", { code: firstCode, printed: "Test" }), /intent/);
    await assert.rejects(sign(session, view, "invalid"), /Incorrect/);
    const simultaneous = await Promise.allSettled([
      sign(session, view, firstCode),
      sign(session, view, firstCode),
    ]);
    assert.equal(simultaneous.filter((r) => r.status === "fulfilled").length, 1);
    await assert.rejects(sign(session, view, firstCode));
    if (s !== "mobility") {
      await assert.rejects(task(session, view, "submit"), /required/);
      if (s === "long-term") {
        const old = (await redeem(token(answers.homeEmail))).session;
        const oldView = await signingView(s, old);
        await task(old, oldView, "code");
        const oldCode = code(answers.homeEmail);
        await task(session, view, "edit");
        await assert.rejects(sign(old, oldView, oldCode));
        const changed = form(3, "prepare", { ...answers, title: "New version" });
        changed.set(slot, new File([new Uint8Array(longCV)], "new.pdf", { type: "application/pdf" }));
        await save(changed);
        const newView = await signingView(s, session);
        assert.notEqual(newView.digest, view.digest);
        await assert.rejects(task(session, view, "submit"));
        await assert.rejects(sign(session, newView, firstCode));
        await prisma.experiencePass.updateMany({
          where: { email: answers.email },
          data: { codeSentAt: null },
        });
        view = newView;
        await task(session, view, "code");
        await sign(session, view, code(answers.email));
      }
      const counters: { who: string; v: Awaited<ReturnType<typeof signingView>>; otp: string }[] = [];
      for (const email of [answers.homeEmail, answers.hostEmail]) {
        const who = (await redeem(token(email))).session;
        const v = await signingView(s, who);
        assert.equal(v.full, null);
        assert.equal(v.digest, view.digest);
        assert.equal(v.status.length, 0);
        assert.doesNotMatch(JSON.stringify(v), /256.25|reviewEmail|letter.pdf|applicant-.*@/);
        assert.equal(await accessibleDocument(app.id, slot, who, false), null);
        await assert.rejects(task(who, v, "submit"));
        await assert.rejects(persistApplication(s, who, form(v.revision)));
        await task(who, v, "code");
        counters.push({ who, v, otp: code(email) });
      }
      await assert.rejects(sign(counters[0].who, counters[0].v, "not-their-code"));
      await Promise.all(counters.map(({ who, v, otp }) => sign(who, v, otp)));
      await assert.rejects(signingView(s, counters[0].who));
      const file = await prisma.experienceDocument.findUniqueOrThrow({
        where: { applicationId_slot: { applicationId: app.id, slot } },
      });
      const update = (content: Uint8Array<ArrayBuffer>) =>
        prisma.experienceDocument.update({
          where: { applicationId_slot: { applicationId: app.id, slot } },
          data: { content },
        });
      await update(new Uint8Array([1, 2]));
      await assert.rejects(task(session, view, "submit"));
      await update(new Uint8Array(file.content));
    }
    assert.ok((await signingView(s, session)).allSigned);
    const toggle = (value: string) => prisma.platformSetting.update({ where: { key }, data: { value } });
    await toggle("closed");
    await assert.rejects(task(session, view, "submit"), /closed/);
    await toggle("open");
    await task(session, view, "submit");
    await assert.rejects(task(session, view, "submit"));
    if (slot) assert.ok(await accessibleDocument(app.id, slot, undefined, true));
    const evidence = await prisma.experienceSignoff.findMany({
      where: { applicationId: app.id, revision: view.revision },
    });
    assert.equal(evidence.length, s === "mobility" ? 1 : 3);
    assert.ok(evidence.every((r) => r.signedAt && r.signedName && r.passId && r.digest === view.digest));
    await prisma.experiencePass.updateMany({
      where: { email: answers.email },
      data: { expiresAt: new Date(0) },
    });
    assert.equal(await mailbox(s, session), null);
    if (slot) assert.equal(await accessibleDocument(app.id, slot, session, false), null);
    const expired = "expired-" + cycle + s + "@example.org";
    await issueLink(s, cycle, expired, "Test", ip, send);
    await prisma.experiencePass.updateMany({ where: { email: expired }, data: { expiresAt: new Date(0) } });
    await assert.rejects(redeem(token(expired)), /expired/);
    await toggle("closed");
    await assert.rejects(save(form(view.revision)), /closed/);
  }
  assert.equal(await prisma.user.count(), before);
  await prisma.$disconnect();
});
