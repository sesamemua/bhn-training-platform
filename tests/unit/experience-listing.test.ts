import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { streams } from "@/lib/experience/applications";
import { exampleDraft } from "@/lib/experience/example";
import { cleanAnswers, errorsFor } from "@/lib/experience/validation";
import { listingKey, listingSlot, quoteInfo } from "@/lib/experience/listing";
import { quotePdf } from "@/lib/experience/listing-pdf";

const long = "https://booking.example.org/path?a=one%20guest&offer=".padEnd(11991, "x") + "&rate=128";
test("full hotel links up to 12,000 characters survive all EXPERIENCE accommodation forms", () => {
  assert.equal(long.length, 12000);
  for (const stream of streams) {
    const answers = { ...exampleDraft(stream).answers, housing: "Yes", listing: long, estimate: "128" };
    assert.equal(cleanAnswers(stream, answers, false).listing, long);
    assert.equal(errorsFor(stream, answers, [], false).listing, undefined);
    for (const listing of [
      long + "!",
      "javascript:alert(1)",
      "https://user:secret@example.org",
      "not a URL",
    ]) {
      assert.ok(errorsFor(stream, { ...answers, listing }, [], false).listing);
      assert.equal(listingKey({ ...answers, listing }), "");
    }
    assert.equal(
      errorsFor(stream, { ...answers, name: "a".repeat(501) }, [], false).name,
      "Please shorten this answer.",
    );
  }
});

test("quote-only PDF records the entry time, includes the long source, and never requires a network fetch", async () => {
  const a = { listing: long, housing: "Yes", estimate: "128" };
  const time = Date.parse("2026-12-17T21:01:01Z");
  const quote = await quotePdf("short-term", a, undefined, time + 50000, time);
  assert.equal(quote.slot, listingSlot);
  assert.deepEqual(quoteInfo(quote.name), { source: "quote", at: time });
  assert.ok((await PDFDocument.load(quote.content)).getPageCount() >= 2);
  assert.notEqual(listingKey(a), listingKey({ ...a, estimate: "220" }));
  assert.equal(listingKey({ ...a, housing: "No" }), "");
});
