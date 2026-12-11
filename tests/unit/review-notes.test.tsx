import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewNotes } from "../../src/components/review/ReviewNotes";

const render = (notes: string) => renderToStaticMarkup(<ReviewNotes>{notes}</ReviewNotes>);

test("review notes render a native, labelled comparison table rather than PDF content", () => {
  const html = render("## VistaPrint pricing\n\nCAD totals. Tax and shipping extra.\n\n| Copies | Glossy | Matte | Uncoated |\n| --- | ---: | ---: | ---: |\n| 500 | $272.99 | $311.99 | $393.89 |");
  assert.match(html, /<h3[^>]*>VistaPrint pricing<\/h3>/);
  assert.match(html, /role="region" aria-label="Review notes table" tabindex="0"/);
  assert.match(html, /<table/);
  assert.match(html, /<thead>/);
  assert.match(html, /<tbody>/);
  for (const value of ["Copies", "Glossy", "Matte", "Uncoated", "$272.99", "$311.99", "$393.89"]) assert.ok(html.includes(value));
  assert.match(html, /text-\[24px\]/);
  assert.match(html, /bg-sky-700/);
  assert.match(html, /bg-teal-700/);
  assert.match(html, /bg-blue-900/);
});

test("plain notes retain line breaks and safe external links", () => {
  const html = render("Cover 2 selected.\nPrint two pages.\n\nhttps://www.vistaprint.ca/marketing-materials/brochures/tri-fold");
  assert.ok(html.includes("Cover 2 selected.\nPrint two pages."));
  assert.match(html, /whitespace-pre-line/);
  assert.match(html, /target="_blank" rel="noopener noreferrer"/);
  assert.match(html, /href="https:\/\/www.vistaprint.ca/);
});

test("notes do not execute HTML or load external tracking images", () => {
  const html = render('<script>alert("xss")</script>\n\n<img src="https://tracker.test/image" onerror="alert(1)">\n\n![tracker](https://tracker.test/pixel)\n\n[unsafe](javascript:alert%281%29)');
  assert.doesNotMatch(html, /<script|<img|onerror=|href="javascript:|src="https:\/\/tracker/);
});
