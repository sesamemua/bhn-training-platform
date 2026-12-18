import test from "node:test";
import assert from "node:assert/strict";
import { sections, stepsOf } from "@/lib/experience/applications";
import { encodeReview, parseReview } from "@/lib/experience/queue";

test("review notes round-trip and old plain notes still read", () => {
  const review = { assessment: "Strong fit.", notes: [{ field: "gap", text: "Clear gap." }] };
  assert.deepEqual(parseReview(encodeReview(review)), review);
  // Marking an application as a test keeps the review, and unmarking drops the flag.
  assert.deepEqual(parseReview(encodeReview({ ...review, test: true })), { ...review, test: true });
  assert.deepEqual(parseReview(encodeReview({ ...review, test: false })), review);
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
