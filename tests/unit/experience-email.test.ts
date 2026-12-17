import test from "node:test";
import assert from "node:assert/strict";
import { emailIssue, errorsFor } from "@/lib/experience/validation";
import { sections, streams } from "@/lib/experience/applications";
import { exampleDraft } from "@/lib/experience/example";
test("all applicant, supervisor and reviewer emails reject invalid formats", () => {
  for (const value of [
    "",
    "wrong",
    "wrong@",
    "no@tld",
    "name @example.org",
    "a".repeat(250) + "@example.org",
  ])
    assert.ok(emailIssue(value));
  assert.equal(emailIssue(" name+alias@example.org "), "");
  for (const s of streams) {
    const { answers } = exampleDraft(s);
    const ids = sections(s, answers, false)
      .flatMap((g) => g.fields)
      .filter((f) => f.type === "email")
      .map((f) => f.id);
    assert.equal(ids.length, s === "mobility" ? 1 : s === "long-term" ? 6 : 3);
    for (const id of ids)
      assert.ok(errorsFor(s, { ...answers, [id]: "wrong" }, [], false)[id]);
  }
});
