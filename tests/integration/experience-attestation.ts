import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PDFDocument } from "pdf-lib";
import { NextRequest } from "next/server";
import { POST as upload } from "@/app/api/experience-applications/[stream]/attestation/route";
import { POST as download } from "@/app/api/experience-applications/[stream]/attestation/download/route";
import { prisma } from "@/lib/prisma";
import {
  uploadScope,
  vaultReady,
  restrictedDownload,
  readAttestation,
  validateAttestation,
} from "@/lib/experience/attestation";
import {
  attestationOnly,
  sections,
  documents,
  streams,
  type Answers,
  type Stream,
} from "@/lib/experience/applications";
import { windowFor } from "@/lib/experience/intake";
import { issueLink, mailboxCookie, redeem, mailbox, type Mail } from "@/lib/experience/mailbox";
import { signingOperation, signingView } from "@/lib/experience/signing";
import { persistApplication, accessibleDocument } from "@/lib/experience/store";

test("rejects editable forms and embedded documents", async () => {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const field = pdf.getForm().createTextField("test");
  field.addToPage(page);
  await assert.rejects(validateAttestation(await pdf.save()));
  field.enableReadOnly();
  await validateAttestation(await pdf.save());
  await pdf.attach(new Uint8Array([1, 2]), "fixture");
  await assert.rejects(validateAttestation(await pdf.save()));
});

test("synthetic isolated KE vault: holds, revision binding, authorization, submission and closure", async () => {
  assert.match(
    process.env.DATABASE_URL ?? "",
    /^postgresql:\/\/\w+@localhost:59438\/exp_baseline\?host=\/tmp\/bhn-exp-test\.[a-zA-Z0-9]+$/,
  );
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  const cycle = "new-test-" + Date.now();
  const dir = mkdtempSync(join(tmpdir(), "vault-test-"));
  const path = join(dir, "test.json");
  Object.assign(process.env, {
    NODE_ENV: "test",
    BHN_TEST_ATTESTATION_PATH: path,
    BHN_EXPERIENCE_DELIVERY: "fixture",
    BHN_EXPERIENCE_MAIL_SECRET: randomBytes(32).toString("hex"),
    BHN_EXPERIENCE_WINDOWS: JSON.stringify(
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
    ),
  });
  const staff: string[] = [];
  const keys = streams.map((s) => windowFor(s)!.key);
  try {
    for (let i = 0; i < 4; i++)
      staff.push(
        (
          await prisma.user.create({
            data: {
              email: i + cycle + "@example.org",
              role: i === 3 ? "superadmin" : "admin",
              emailVerified: new Date(),
            },
          })
        ).id,
      );
    const actor = (index: number) => ({ id: staff[index], admin: true });
    assert.equal(vaultReady(), false);
    writeFileSync(path, JSON.stringify({ key: randomBytes(32).toString("hex"), staff: staff.slice(0, 3) }), {
      mode: 0o600,
    });
    assert.ok(vaultReady());
    const doc = await PDFDocument.create();
    doc.addPage().drawText("Synthetic only");
    const pdf = await doc.save();
    doc.addPage();
    const letter = await doc.save();
    const origin = "https://portal.example.org";
    for (const s of streams) {
      const key = windowFor(s)!.key;
      const ip = "fixture-" + cycle + s;
      const a: Answers = {
        name: "Test",
        months: "4",
        start: "2027-01-01",
        end: s === "short-term" ? "2027-01-25" : "2027-04-30",
        travel: "Yes",
        housing: "No",
        mobility: "Yes",
        VehicleRental: "250",
        destination: "International",
        securityRisk: "Yes",
      };
      for (const field of ["email", "homeEmail", "hostEmail"])
        a[field] = field.toLowerCase() + cycle + s + "@example.org";
      for (const f of sections(s, a, false).flatMap((g) => g.fields))
        if (!a[f.id] && !f.optional)
          a[f.id] =
            f.options?.[0] ??
            (f.type === "check" ? "yes" : f.type === "email" ? f.id + "@example.org" : "Synthetic");
      const messages = new Map<string, string>();
      const send: Mail = async (to, _subject, text) => {
        messages.set(to, text);
      };
      const getSession = async (email: string) =>
        (await redeem(messages.get(email)!.split("#")[1].split("\n")[0])).session;
      await prisma.platformSetting.create({ data: { key, value: "open" } });
      const toggle = (value: string) => prisma.platformSetting.update({ where: { key }, data: { value } });
      await issueLink(s, cycle, a.email, "Test", ip, send);
      const session = await getSession(a.email);
      const scope = uploadScope((await mailbox(s, session))!.id);
      const request = (
        revision: number,
        override: Record<string, string> = {},
        body: Uint8Array = pdf,
        stream: Stream = s,
        read = false,
      ) => {
        const req = new NextRequest(
          origin + "/api/experience-applications/" + stream + "/attestation" + (read ? "/download" : ""),
          {
            method: "POST",
            headers: {
              origin,
              "x-bhn-application": "v7",
              "content-type": "application/pdf",
              "content-length": String(body.length),
              "x-bhn-scope": scope,
              "x-bhn-revision": String(revision),
              "x-bhn-confirm": "signed",
              cookie: mailboxCookie(stream) + "=" + session,
              ...override,
            },
            body: read ? undefined : new Uint8Array(body),
          },
        );
        return (read ? download : upload)(req, { params: Promise.resolve({ stream }) });
      };
      if (s === "mobility") {
        assert.equal((await request(1)).status, 404);
        continue;
      }
      const save = (
        revision: number,
        action = "save",
        slot = "",
        name = "test.pdf",
        content: Uint8Array = letter,
      ) => {
        const form = new FormData();
        form.set("metadata", JSON.stringify({ cycle, revision, action, answers: a, remove: [] }));
        for (const k of slot === "all" ? documents(s, a).map((d) => d.slot) : [slot])
          if (k) form.set(k, new File([new Uint8Array(content)], name, { type: "application/pdf" }));
        return persistApplication(s, session, form);
      };
      a.destination = "Within Canada";
      const { id } = await save(0);
      const where = { applicationId: id };
      assert.equal((await request(1)).status, 409);
      await assert.rejects(save(1, "save", "homeLetter", "signed-attestation.pdf"), /Protected B/);
      a.destination = "International";
      await save(1);
      await assert.rejects(save(2, "save", "attestation"), /Unexpected|Protected B/);
      await assert.rejects(save(2, "prepare", "all"), /Protected B/);
      chmodSync(path, 0o644);
      assert.equal((await request(2)).status, 503);
      chmodSync(path, 0o600);
      await toggle("closed");
      assert.equal((await request(2)).status, 403);
      await toggle("open");
      assert.equal((await request(2, { cookie: "" })).status, 401);
      assert.equal((await request(2, { origin: "https://elsewhere.example.org" })).status, 403);
      assert.equal((await request(2, { "x-bhn-confirm": "" })).status, 422);
      assert.equal((await request(2, { "content-length": "9999999" })).status, 413);
      assert.equal((await request(2, {}, new Uint8Array([1]))).status, 422);
      assert.equal((await request(2, {}, pdf, s === "short-term" ? "long-term" : "short-term")).status, 403);
      assert.equal(await prisma.experienceAttestation.count({ where }), 0);
      const pair = await Promise.all([request(2), request(2)]);
      assert.deepEqual(pair.map((r) => r.status).sort(), [200, 409]);
      const sealed = await prisma.experienceAttestation.findUniqueOrThrow({ where });
      assert.ok(!Buffer.from(sealed.sealed).includes(Buffer.from("Synthetic")));
      assert.equal(sealed.sealed.length, pdf.length + 28);
      const app = await prisma.experienceApplication.findUniqueOrThrow({ where: { id } });
      await assert.rejects(readAttestation(prisma, { ...app, cycle: "wrong" }));
      const update = (bytes: Uint8Array) =>
        prisma.experienceAttestation.update({ where, data: { sealed: new Uint8Array(bytes) } });
      const tampered = new Uint8Array(sealed.sealed);
      tampered[14] ^= 1;
      await update(tampered);
      const get = (revision: number, headers: Record<string, string> = {}) =>
        request(revision, headers, pdf, s, true);
      assert.equal((await get(3)).status, 503);
      await update(sealed.sealed);
      const owner = await get(3);
      assert.equal(owner.status, 200);
      assert.match(owner.headers.get("cache-control")!, /no-store/);
      assert.deepEqual(new Uint8Array(await owner.arrayBuffer()), pdf);
      const other = "second" + a.email;
      await issueLink(s, cycle, other, "Second", ip, send);
      assert.equal(
        (await get(3, { cookie: mailboxCookie(s) + "=" + (await getSession(other)) })).status,
        403,
      );
      await assert.rejects(restrictedDownload(actor(0), id, s));
      await assert.rejects(save(3, "save", "homeLetter", "letter.pdf", pdf), /Protected B/);
      if (s === "long-term") {
        await assert.rejects(save(3, "prepare", "all"), /Protected B/);
        a.securityRisk = attestationOnly;
        await save(3);
        assert.equal(await prisma.experienceAttestation.count({ where }), 0);
        assert.equal((await get(3)).status, 409);
        await assert.rejects(save(4, "prepare", "all"), /Protected B/);
        assert.equal((await request(4)).status, 200);
      }

      let rev = s === "short-term" ? 3 : 5;
      const prepared = await save(rev, "prepare", "all");
      assert.equal(prepared.status, "signing");
      assert.equal((await request(prepared.revision)).status, 409);
      if (s === "long-term") {
        const first = await signingView(s, session);
        await signingOperation(
          s,
          session,
          { kind: "edit", revision: first.revision, digest: first.digest },
          ip,
          send,
        );
        assert.equal(await prisma.experienceAttestation.count({ where }), 0);
        rev = first.revision + 1;
        assert.equal((await request(rev)).status, 200);
        await save(rev + 1, "prepare");
      }
      for (const email of [a.email, a.homeEmail, a.hostEmail]) {
        const who = email === a.email ? session : await getSession(email);
        const { revision, digest, name, full } = await signingView(s, who);
        if (who !== session) {
          assert.equal(full, null);
          const code = uploadScope((await mailbox(s, who))!.id);
          assert.equal(
            (await get(revision, { cookie: mailboxCookie(s) + "=" + who, "x-bhn-scope": code })).status,
            403,
          );
        }
        await signingOperation(s, who, { kind: "code", revision, digest }, ip, send);
        const code = messages.get(email)!.match(/code is (\d{8})/)![1];
        await signingOperation(
          s,
          who,
          { kind: "sign", revision, digest, code, intent: true, printed: name },
          ip,
          send,
        );
      }
      const { revision, digest } = await signingView(s, session);
      await signingOperation(s, session, { kind: "submit", revision, digest }, ip, send);
      assert.equal(await accessibleDocument(id, "attestation", session, true), null);
      assert.equal(
        await prisma.experienceDocument.count({ where: { applicationId: id, slot: "attestation" } }),
        0,
      );
      for (const i of [0, 1, 2]) assert.ok((await restrictedDownload(actor(i), id, s)).equals(pdf));
      await assert.rejects(restrictedDownload(actor(3), id, s));
      await assert.rejects(restrictedDownload({ ...actor(1), admin: false }, id, s));
      await prisma.user.update({ where: { id: staff[1] }, data: { email: a.homeEmail } });
      await assert.rejects(restrictedDownload(actor(1), id, s));
      await prisma.user.update({ where: { id: staff[1] }, data: { email: "1" + cycle + "@example.org" } });
      await prisma.user.update({ where: { id: staff[2] }, data: { isActive: false } });
      await assert.rejects(restrictedDownload(actor(2), id, s));
      await prisma.user.update({ where: { id: staff[2] }, data: { isActive: true } });
      assert.equal((await request(revision)).status, 409);
      await toggle("closed");
      assert.equal((await get(revision)).status, 403);
      assert.ok((await restrictedDownload(actor(0), id, s)).equals(pdf));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
    await prisma.experienceSignoff.deleteMany({ where: { application: { cycle } } });
    await prisma.experienceApplication.deleteMany({ where: { cycle } });
    await prisma.experiencePass.deleteMany({ where: { cycle } });
    await prisma.user.deleteMany({ where: { id: { in: staff } } });
    await prisma.platformSetting.deleteMany({ where: { key: { in: keys } } });
    await prisma.$disconnect();
  }
});
