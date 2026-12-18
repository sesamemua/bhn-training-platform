import test from "node:test";
import assert from "node:assert/strict";
import { sections, stepsOf } from "@/lib/experience/applications";
import { encodeReview, parseReview } from "@/lib/experience/queue";

test("review notes round-trip and old plain notes still read", () => {
  const review = { assessment: "Strong fit.", notes: [{ field: "gap", text: "Clear gap." }] };
  assert.deepEqual(parseReview(encodeReview(review)), review);
  // A test flag stored before 2026-12-18 is ignored: every application is treated as real.
  assert.deepEqual(parseReview(JSON.stringify({ v: 1, ...review, test: true })), review);
  assert.deepEqual(parseReview("Sample assessment completed."), {
    assessment: "Sample assessment completed.",
    notes: [],
  });
  assert.deepEqual(parseReview(null), { assessment: "", notes: [] });
});

test("reviewer and expense sections share one applicant step", () => {
  const a = { destination: "International", mobility: "Yes", housing: "Yes", travel: "Yes" };
  const titles = stepsOf(sections("long-term", a, true)).map((s) => s.title);
  assert.equal(titles.filter((t) => t === "Arm’s-length reviewers").length, 1);
  assert.equal(titles.filter((t) => t === "Travel and accommodation").length, 1);
  assert.deepEqual(
    stepsOf(sections("mobility", a, true)).map((s) => s.title),
    ["Applicant", "Placement", "Training site", "Travel and accommodation"],
  );
});
