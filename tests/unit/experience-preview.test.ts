import { test } from "node:test";
import assert from "node:assert/strict";
import { GET } from "@/app/apply/experience/test/[stream]/route";
import { intake, testerCookie } from "@/lib/experience/intake";
import { exampleDraft } from "@/lib/experience/example";
import { streams } from "@/lib/experience/applications";
import { draftDeadline, draftLifetime, draftExpired } from "@/lib/experience/draft-policy";
import { errorsFor } from "@/lib/experience/validation";
import { torontoInput, utcFromInput, within, roundSchema } from "@/lib/experience/rounds";

test("the hidden test entrance marks the browser as a tester and opens the real form", async () => {
  const hit = (stream: string) =>
    GET(new Request("http://127.0.0.1/x"), { params: Promise.resolve({ stream }) });
  for (const stream of streams) {
    const res = await hit(stream);
    assert.equal(res.status, 307);
    assert.equal(res.headers.get("location"), "/apply/experience/" + stream);
    assert.match(res.headers.get("set-cookie") ?? "", new RegExp(testerCookie + "=1.*HttpOnly", "i"));
    const { answers, files } = exampleDraft(stream);
    assert.deepEqual(
      errorsFor(
        stream,
        answers,
        files.map((f) => f.slot),
        false,
      ),
      {},
    );
  }
  assert.equal((await hit("venture-lift")).status, 404);
});

test("staff testing opens the gate without listing the application publicly", async (t) => {
  const saved = { ...process.env };
  t.after(() => {
    process.env = saved;
  });
  Object.assign(process.env, {
    NODE_ENV: "test",
    BHN_EXPERIENCE_DELIVERY: "fixture",
    BHN_EXPERIENCE_MAIL_SECRET: "x".repeat(32),
  });
  const now = Date.parse("2026-12-18T12:00:00Z");
  const round = (extra: object) => ({
    platformSetting: {
      findUnique: async () => ({
        value: JSON.stringify({
          round: 7,
          startsAt: "2026-12-17T21:56:00.000Z",
          endsAt: "2027-01-31T04:59:00.000Z",
          enabled: false,
          ...extra,
        }),
        updatedAt: new Date(now),
      }),
    },
  });
  const gate = (extra: object) => intake("long-term", round(extra) as never, now);
  assert.deepEqual(
    (({ open, listed, testing }) => ({ open, listed, testing }))(await gate({ testing: true })),
    { open: true, listed: false, testing: true },
  );
  assert.deepEqual((({ open, listed }) => ({ open, listed }))(await gate({})), {
    open: false,
    listed: false,
  });
  assert.deepEqual((({ open, listed }) => ({ open, listed }))(await gate({ enabled: true })), {
    open: true,
    listed: true,
  });
});

test("Toronto schedule boundaries, DST and round safeguards", () => {
  const start = "2026-12-17T16:50";
  const end = "2027-01-30T23:59";
  const w = roundSchema.parse({
    round: 7,
    startsAt: utcFromInput(start),
    endsAt: utcFromInput(end),
    enabled: false,
  });
  assert.equal(w.endsAt, "2027-01-31T04:59:00.000Z");
  assert.equal(torontoInput(w.startsAt), start);
  assert.equal(torontoInput(w.endsAt), end);
  assert.equal(utcFromInput("2027-07-30T23:59"), "2027-07-31T03:59:00.000Z");
  for (const invalid of [
    "2027-11-07T01:30",
    "2027-03-14T02:30",
    "2027-02-30T13:00",
    "202700-01-14T13:00",
    "bad",
  ])
    assert.throws(() => utcFromInput(invalid));
  assert.equal(within(w, Date.parse(w.startsAt) - 1), false);
  assert.equal(within(w, Date.parse(w.startsAt)), true);
  assert.equal(within(w, Date.parse(w.endsAt) - 1), true);
  assert.equal(within(w, Date.parse(w.endsAt)), false);
  assert.equal(roundSchema.safeParse({ ...w, round: 6 }).success, false);
  assert.equal(roundSchema.safeParse({ ...w, endsAt: w.startsAt }).success, false);
});

test("exactly 21 elapsed days across DST, no cutoff for previous drafts or submitted records", () => {
  const start = Date.parse("2027-03-01T12:00:00.000Z");
  const due = start + 21 * 86400000;
  assert.equal(start + draftLifetime, due);
  const row = { draftExpiresAt: new Date(due), submittedAt: null };
  assert.equal(draftExpired(row, due - 1), false);
  assert.equal(draftExpired(row, due), true);
  assert.equal(draftExpired({ ...row, submittedAt: new Date(start) }, due), false);
  assert.equal(draftExpired({ ...row, draftExpiresAt: null }, due), false);
  assert.match(draftDeadline(row.draftExpiresAt.toISOString()), /8:00:00/);
});
