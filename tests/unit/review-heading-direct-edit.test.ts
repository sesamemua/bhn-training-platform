import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM, VirtualConsole } from "jsdom";
import { overlaySource } from "../../src/lib/page-review/overlay-source";

for (const surface of ["report", "newsletter", "social", "website"] as const) {
  test(`${surface}: clicking a heading edits its whole semantic field and preserves draft permissions`, async () => {
    const errors: Error[] = [], writes: { url: string; method: string }[] = [];
    const console = new VirtualConsole(); console.on("jsdomError", error => errors.push(error));
    const field = surface === "report" ? 'data-bhn-review-text aria-label="Story subheading"' : surface === "social" ? 'data-copy-part="0"' : '';
    const heading = `<h3 id="heading" ${field}>Alpha Biosensing <strong>• Nicholas Kotoulas</strong></h3>`;
    const body = surface === "report" ? `<div data-report-paper><article data-print-page>${heading}</article></div>` : surface === "social"
      ? `<div data-social-review><article data-copy-page data-copy-editable="true" data-copy-version="2">${heading}</article></div>` : `<main>${heading}</main>`;
    const dom = new JSDOM(`<!doctype html><body>${body}<button id="outside">Leave text</button></body>`, {
      url: "https://review.test/fixture", runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: console,
    });
    const { window } = dom, doc = window.document;
    window.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    const script = doc.createElement("script"); script.dataset.round = "2"; script.dataset.viewer = "signed";
    Object.defineProperty(doc, "currentScript", { configurable: true, value: script });
    window.fetch = (async (url: string, init: RequestInit = {}) => {
      if (init.method && init.method !== "GET") writes.push({ url, method: init.method });
      return { ok: true, json: async () => url.endsWith("/document")
        ? { ok: true, editable: true, round: 2, revision: "a".repeat(64), images: [] }
        : { ok: true, review: { round: 2, status: "open", title: "Fixture" }, comments: [], viewer: { name: "Editor", kind: "user", role: "instructor" } } };
    }) as typeof window.fetch;
    const endpoint = "https://review.test/review";
    window.eval(overlaySource(endpoint, "Fixture", true, surface === "report" || surface === "social" ? endpoint : null,
      surface === "social" ? "social" : "report", { contextualHtml: surface === "newsletter", website: surface === "website" }));
    try {
      await new Promise(resolve => setTimeout(resolve, 30));
      const node = doc.querySelector("#heading")!, original = node.innerHTML;
      node.querySelector("strong")!.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
      const editor = doc.querySelector('[data-bhn-rv-inline-text]')!;
      assert.ok(editor, "a heading opens direct caret editing instead of swallowing the click");
      assert.equal(editor.textContent, node.textContent);
      assert.equal(doc.activeElement, editor);
      assert.equal(doc.querySelectorAll('[data-bhn-rv-inline-text]').length, 1);
      doc.querySelector("#outside")!.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
      await new Promise(resolve => setTimeout(resolve, 0));
      assert.equal(node.innerHTML, original, "unchanged focus/blur preserves inline emphasis");
      assert.equal(writes.length, 0, "opening and leaving text does not publish, post a suggestion, or save a revision");
      assert.deepEqual(errors, []);
    } finally { (window as unknown as { __bhnReviewCleanup?: () => void }).__bhnReviewCleanup?.(); window.close(); }
  });
}
