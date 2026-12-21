import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { streams, type Stream } from "@/lib/experience/applications";
import { exampleDraft } from "@/lib/experience/example";
import { windowFor } from "@/lib/experience/intake";
import { issueLink, mailbox, redeem, type Mail } from "@/lib/experience/mailbox";
import { accessibleDocument, persistApplication } from "@/lib/experience/store";
import { signingView } from "@/lib/experience/signing";
import { purgeExpiredExperienceDrafts } from "@/lib/experience/retention";
import { draftDeadline, draftLifetime } from "@/lib/experience/draft-policy";
import { pipeline } from "@/lib/experience/review-store";

test("EXP only: accountless resume, expiry, isolated cleanup, protected records and fresh start", async () => {
  assert.match(process.env.DATABASE_URL ?? "",
    /^postgresql:\/\/\w+@localhost:59438\/exp_expiry\?host=\/tmp\/bhn-exp-test\.[a-zA-Z0-9]+$/);
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  const cycle = "new-expiry-" + Date.now();
  const now = Date.now();
  Object.assign(process.env, {
    NODE_ENV: "test",
    BHN_EXPERIENCE_DELIVERY: "fixture",
    BHN_EXPERIENCE_MAIL_SECRET: randomBytes(32).toString("hex"),
    BHN_EXPERIENCE_WINDOWS: JSON.stringify(Object.fromEntries(streams.map(stream => [stream, {
      cycle,
      startsAt: new Date(now - 60000).toISOString(),
      endsAt: new Date(now + 3600000).toISOString(),
    }]))),
  });
  const email = "demo@example.org";
  const supervisor = "adviser@example.org";
  const ip = "fixture";
  const messages = new Map<string, string>();
  const mail: Mail = async (to, _, body) => { messages.set(to, body); };
  const link = (to = email) => messages.get(to)!.split("#")[1].split("\n")[0];
  const before = await prisma.user.count();
  const active: Record<string, string> = {};
  const ids: Record<string, string> = {};
  const save = (stream: Stream, session: string, revision: number) => {
    const data = new FormData();
    const answers = { ...exampleDraft(stream).answers, email, name: "Sample " + revision };
    data.set("metadata", JSON.stringify({ cycle, action: "save", revision, answers, remove: [] }));
    return persistApplication(stream, session, data);
  };
  const ageLinks = async () => {
    await prisma.experiencePass.updateMany({
      where: { cycle }, data: { createdAt: new Date(now - 7200000) },
    });
  };
  const age = { draftExpiresAt: new Date(now - 1000), createdAt: new Date(now - draftLifetime - 1000) };
  for (const stream of streams) {
    await prisma.platformSetting.create({ data: { key: windowFor(stream)!.key, value: "open" } });
    await issueLink(stream, cycle, email, "Sample", ip, mail);
    const rolling = stream === "short-term";
    assert.match(messages.get(email)!, rolling ? /28 days/ : /21 days/);
    const { session } = await redeem(link());
    await assert.rejects(redeem(link()), /expired/);
    const saved = await save(stream, session, 0);
    const row = await prisma.experienceApplication.findUniqueOrThrow({ where: { id: saved.id } });
    const lifetime = rolling ? 28 * 86400000 : draftLifetime;
    assert.equal(+row.draftExpiresAt! - +row.createdAt, lifetime);
    await ageLinks();
    await issueLink(stream, cycle, email.toUpperCase(), "Different", ip, mail);
    assert.ok(messages.get(email)!.includes(draftDeadline(row.draftExpiresAt!.toISOString())));
    const next = (await redeem(link())).session;
    await assert.rejects(redeem(link()), /expired/);
    const expiry = async () => (await prisma.experienceApplication.findUniqueOrThrow({ where: { id: saved.id } })).draftExpiresAt;
    assert.deepEqual(await expiry(), row.draftExpiresAt);
    const saving = Date.now();
    const resumed = await save(stream, next, 1);
    assert.equal(resumed.id, row.id);
    assert.equal(resumed.revision, 2);
    if (rolling) {
      assert.ok(+resumed.draftExpiresAt! >= saving + lifetime && +resumed.draftExpiresAt! <= Date.now() + lifetime);
      await assert.rejects(save(stream, next, 1));
      assert.deepEqual(await expiry(), resumed.draftExpiresAt);
    } else assert.deepEqual(resumed.draftExpiresAt, row.draftExpiresAt);
    active[stream] = next;
    ids[stream] = row.id;
    await ageLinks();
  }

  const stream = "short-term";
  const id = ids[stream];
  await prisma.experienceApplication.update({
    where: { id }, data: {
      status: "signing",
      files: { create: { slot: "homeLetter", name: "fixture.pdf", content: new Uint8Array([1]) } },
      attestation: { create: { revision: 2, sealed: new Uint8Array([2]) } },
    },
  });
  const invite = await prisma.experienceSignoff.create({ data: {
    applicationId: id, revision: 2, role: "home", email: supervisor, digest: "fixture", declaration: "sample",
  } });
  await issueLink(stream, cycle, supervisor, "Home", ip, mail, invite.id);
  const countersign = (await redeem(link(supervisor))).session;
  assert.ok(await mailbox(stream, countersign));
  await ageLinks();
  await issueLink(stream, cycle, supervisor, "Applicant", ip, mail);
  const independent = (await redeem(link(supervisor))).session;
  await issueLink(stream, cycle, email, "Sample", ip, mail);
  const stale = link();
  await prisma.experiencePass.updateMany({
    where: { scope: invite.id }, data: { codeHash: "fixture", codeUntil: new Date(now + 300000) },
  });
  await prisma.experienceApplication.update({ where: { id }, data: age });
  assert.equal(await mailbox(stream, active[stream]), null);
  assert.equal(await mailbox(stream, countersign), null);
  assert.equal(await accessibleDocument(id, "homeLetter", active[stream], false), null);
  await assert.rejects(redeem(stale), /expired/);
  await assert.rejects(signingView(stream, countersign));
  await assert.rejects(save(stream, active[stream], 2));
  const staff = { id: "staff", admin: true, email: "staff@example.org" };
  await assert.rejects(pipeline({ ...staff, admin: false }), /Forbidden/);
  assert.equal((await pipeline(staff)).find(p => p.stream === stream)!.counts.signing, 0);

  const preserved = [
    { status: "draft", draftExpiresAt: null },
    { status: "submitted", submittedAt: new Date(now - 2000) },
    { status: "draft", submittedAt: new Date(now - 2000) },
    { status: "reviewed", reviewedAt: new Date(now - 2000) },
    { status: "returned" },
    { status: "draft", reviewNote: "Hold" },
    { status: "draft", reviewedBy: "staff" },
    { status: "hold" },
    { status: "draft", stream: "unknown" },
  ];
  for (const [i, data] of preserved.entries()) {
    await prisma.experienceApplication.create({ data: {
      ...age, stream, ...data, userId: "keep" + i, cycle, answers: { email: "old@example.org" },
      signoffs: { create: {
        role: "applicant", email: "old@example.org", revision: 1, signedAt: new Date(now - 2000),
        declaration: "evidence", digest: "signed",
      } },
    } });
  }
  const runs = await Promise.all([purgeExpiredExperienceDrafts(), purgeExpiredExperienceDrafts()]);
  assert.equal(runs[0].deleted + runs[1].deleted, 1);
  assert.equal(runs[0].failed + runs[1].failed, 0);
  assert.equal(await prisma.experienceApplication.count({ where: { cycle, userId: { startsWith: "keep" } } }), preserved.length);
  assert.equal(await prisma.experienceSignoff.count({ where: { application: { cycle }, signedAt: { not: null } } }), preserved.length);
  assert.equal(await prisma.experienceApplication.count({ where: { id } }), 0);
  assert.equal(await prisma.experienceDocument.count({ where: { applicationId: id } }), 0);
  assert.equal(await prisma.experienceAttestation.count({ where: { applicationId: id } }), 0);
  assert.equal(await prisma.experienceSignoff.count({ where: { applicationId: id } }), 0);
  assert.equal(await prisma.experiencePass.count({
    where: { cycle, stream, OR: [{ email }, { scope: invite.id }] },
  }), 0);
  assert.ok(await mailbox(stream, independent));
  assert.ok(await mailbox("mobility", active.mobility));
  await assert.rejects(redeem(stale));
  await assert.rejects(save(stream, active[stream], 0));

  // Before the scheduled sweep, a new link must start clean, never restore previous files or answers.
  await prisma.experienceApplication.update({ where: { id: ids.mobility }, data: age });
  await issueLink("mobility", cycle, email, "Sample", ip, mail);
  assert.equal(await mailbox("mobility", active.mobility), null);
  const replacement = await save("mobility", (await redeem(link())).session, 0);
  assert.notEqual(replacement.id, ids.mobility);
  assert.equal(replacement.revision, 1);
  assert.ok(await mailbox("long-term", active["long-term"]));
  assert.equal(await prisma.user.count(), before);
});
