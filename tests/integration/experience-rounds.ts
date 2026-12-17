import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { prisma } from "@/lib/prisma";
import { streams, type Stream } from "@/lib/experience/applications";
import { readRound, scheduleKey, setRounds, torontoInput } from "@/lib/experience/rounds";
import { intake, publicStatus } from "@/lib/experience/intake";
import { GET } from "@/app/api/public/experience/preview/[stream]/route";
import ExperiencePreviewPage from "@/app/apply/experience/test/[stream]/page";
import { openGate } from "@/lib/experience/mailbox";

test("staff schedules and anonymous test forms do not enable applicant writes", async () => {
  assert.match(
    process.env.DATABASE_URL ?? "",
    /^postgresql:\/\/\w+@localhost:59438\/exp_expiry\?host=\/tmp\/bhn-exp-test\.[a-zA-Z0-9]+$/,
  );
  assert.equal(process.env.DIRECT_URL, process.env.DATABASE_URL);
  Object.assign(process.env, {
    NODE_ENV: "test",
    BHN_EXPERIENCE_DELIVERY: "fixture",
    BHN_EXPERIENCE_MAIL_SECRET: randomUUID(),
  });
  delete process.env.BHN_EXPERIENCE_WINDOWS;
  const staff = await prisma.user.create({
    data: { name: "Staff", email: randomUUID() + "@example.org", role: "superadmin" },
  });
  const actor = { id: staff.id, superadmin: true };
  const before = await prisma.experienceApplication.count();
  const request = {
    streams,
    versions: Object.fromEntries(streams.map((s) => [s, null])),
    round: 7,
    start: torontoInput(new Date(Date.now() - 3600000).toISOString()),
    end: torontoInput(new Date(Date.now() + 86400000).toISOString()),
    confirmNext: false,
  };
  const save = (input: unknown, as = actor) => prisma.$transaction((tx) => setRounds(tx, as, input));
  const status = async (stream: Stream) =>
    (await GET(new Request("https://example.org/"), { params: Promise.resolve({ stream }) })).json();
  await assert.rejects(save(request, { ...actor, superadmin: false }), /superadmin/);
  await assert.rejects(save({ ...request, round: 6 }));
  await assert.rejects(save({ ...request, end: request.start }));
  await save(request);
  assert.equal(
    await prisma.auditLog.count({ where: { actorId: staff.id, action: "experience.round.schedule" } }),
    3,
  );
  const versions: Record<string, string> = {};
  for (const stream of streams) {
    const row = await readRound(prisma, stream);
    assert.ok(row);
    versions[stream] = row.version;
    assert.equal(row.enabled, false);
    const gate = await intake(stream);
    assert.equal(gate.cycle, "new-round-7");
    assert.equal(gate.ready, true);
    assert.equal(gate.open, false);
    assert.equal((await publicStatus()).streams[stream].open, false);
    await assert.rejects(
      prisma.$transaction((tx) => openGate(tx, stream, gate.cycle)),
      /closed/,
    );
    assert.deepEqual(await status(stream), { round: 7, active: true });
    const html = renderToStaticMarkup(await ExperiencePreviewPage({ params: Promise.resolve({ stream }) }));
    assert.match(html, /Round 7/);
    assert.match(html, /New application/);
    assert.doesNotMatch(html, /example.org|Request test link|readOnly|Sample-/i);
  }
  assert.equal(await prisma.experienceApplication.count(), before);
  await assert.rejects(save(request), /administrator/);
  await assert.rejects(save({ ...request, versions, round: 8 }), /confirm/);
  const next = {
    ...request,
    versions,
    streams: ["long-term"],
    end: torontoInput(new Date(Date.now() + 172800000).toISOString()),
  };
  const results = await Promise.allSettled([save(next), save(next)]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  await assert.rejects(save({ ...request, versions, round: 8, confirmNext: true }));
  assert.equal((await readRound(prisma, "short-term"))!.round, 7);
  const row = await readRound(prisma, "long-term");
  assert.ok(row);
  const { round, startsAt, endsAt } = row;
  await prisma.platformSetting.update({
    where: { key: scheduleKey("long-term") },
    data: { value: JSON.stringify({ round, startsAt, endsAt, enabled: true }) },
  });
  assert.equal((await intake("long-term", prisma, Date.parse(startsAt))).open, true);
  assert.equal((await intake("long-term", prisma, Date.parse(endsAt))).open, false);
  assert.equal((await intake("short-term")).open, false);
  await save({
    ...request,
    versions,
    streams: ["short-term"],
    round: 8,
    confirmNext: true,
    start: request.end,
    end: next.end,
  });
  assert.deepEqual(await status("short-term"), { round: 8, active: false });
  assert.equal((await intake("short-term")).open, false);
  await prisma.platformSetting.update({ where: { key: scheduleKey("mobility") }, data: { value: "broken" } });
  assert.equal((await intake("mobility")).open, false);
});
