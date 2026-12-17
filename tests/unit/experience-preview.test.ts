import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import ExperiencePreviewPage, { metadata } from "@/app/apply/experience/test/[stream]/page";
import { exampleDraft } from "@/lib/experience/example";
import { streams } from "@/lib/experience/applications";
import { draftDeadline, draftLifetime, draftExpired } from "@/lib/experience/draft-policy";
import { errorsFor } from "@/lib/experience/validation";
import { ApplicantPreview } from "@/components/experience/ApplicantPreview";
import { createElement } from "react";
import { torontoInput, utcFromInput, within, roundSchema } from "@/lib/experience/rounds";

test("public previews are applicant only, even with no request, intake or staff session", async () => {
  assert.equal(metadata.robots.index, false);
  const page = (stream: string) => ExperiencePreviewPage({ params: Promise.resolve({ stream }) });
  for (const stream of streams) {
    const closed = renderToStaticMarkup(await page(stream));
    assert.match(closed, /Test applications are closed/);
    const html = renderToStaticMarkup(createElement(ApplicantPreview, { stream, round: 7 }));
    assert.match(html, /New application/);
    assert.match(html, /id="name"/);
    assert.match(html, /id="email"/);
    assert.doesNotMatch(html, /example.org|readOnly|Simulated inbox|Request test link|Sample-/i);
    assert.doesNotMatch(html, /\/admin\/|\/login|\/api\/experience-applications|mailto:|formaction=/i);
    assert.doesNotMatch(html, /<input[^>]+type="file"[^>]+name=/);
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
  await assert.rejects(page("venture-lift"), /NEXT_HTTP_ERROR_FALLBACK;404/);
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
