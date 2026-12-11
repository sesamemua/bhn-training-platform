import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReviewNotes } from "../../src/components/review/ReviewNotes";

const render = (notes: string) => renderToStaticMarkup(<ReviewNotes>{notes}</ReviewNotes>);

test("review notes render a compact neutral table with only the totals emphasized", () => {
  const html = render("### Glossy printing - CAD\n\n| Quantity | Glossy total |\n| --- | ---: |\n| 500 | **$272.99** |");
  assert.match(html, /<h4[^>]*>Glossy printing - CAD<\/h4>/);
  assert.match(html, /role="region" aria-label="Review notes table" tabindex="0"/);
  assert.match(html, /<table/);
  assert.match(html, /<thead>/);
  assert.match(html, /<tbody>/);
  for (const value of ["Quantity", "Glossy total", "$272.99"]) assert.ok(html.includes(value));
  assert.match(html, /<strong[^>]*>\$272\.99<\/strong>/);
  assert.match(html, /text-\[14px\]/);
  assert.match(html, /w-max min-w-\[16rem\]/);
  assert.doesNotMatch(html, /bg-sky|bg-teal|bg-blue|text-\[24px\]/);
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
