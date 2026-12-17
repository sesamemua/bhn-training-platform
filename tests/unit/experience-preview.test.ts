import { test } from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import ExperiencePreviewPage, { metadata } from "@/app/apply/experience/test/[stream]/page";
import { exampleDraft } from "@/lib/experience/example";
import { streams } from "@/lib/experience/applications";
import { draftDeadline, draftLifetime, draftExpired } from "@/lib/experience/draft-policy";
import { errorsFor } from "@/lib/experience/validation";

test("public previews are applicant only, even with no request, intake or staff session", async () => {
  assert.equal(metadata.robots.index, false);
  const page = (stream: string) => ExperiencePreviewPage({ params: Promise.resolve({ stream }) });
  for (const stream of streams) {
    const html = renderToStaticMarkup(await page(stream));
    assert.match(html, /Request test link/);
    assert.match(html, /21 days/);
    assert.match(html, /example.org/);
    assert.doesNotMatch(html, /\/admin\/|\/login|type="file"|\/api\/experience-applications|mailto:/i);
    const { answers, files } = exampleDraft(stream);
    assert.deepEqual(errorsFor(stream, answers, files.map(f => f.slot), false), {});
  }
  await assert.rejects(page("venture-lift"), /NEXT_HTTP_ERROR_FALLBACK;404/);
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
