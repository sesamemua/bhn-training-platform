import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import ts from "typescript";
import { designOutput, outputPages, reviewPdfKey } from "../../src/lib/design-review/output";
import { archiveDesignRound } from "../../src/lib/design-review/versions";
import type { Page } from "../../src/lib/design-review/types";

const a: Page = { key: "design-review/a.jpg", url: "https://assets.test/design-review/a.jpg", w: 300, h: 200, paper: [432, 288] };
const b: Page = { key: "design-review/b.png", url: "https://assets.test/design-review/b.png", w: 200, h: 300 };
const art = { id: "id", title: "Brochure: 2026", round: 3, pages: [b, a],
  versions: archiveDesignRound({ round: 1, pages: [a], versions: [] }) };

test("only the exact current or archived pages, including original physical dimensions, can be exported", () => {
  assert.deepEqual(outputPages(art, 1), [a]);
  assert.deepEqual(outputPages(art, 3), [b, a]);
  for (const round of [0, 2, 4]) assert.equal(outputPages(art, round), null);
  assert.equal(outputPages({ ...art, pages: [] }, 3), null);
  assert.equal(outputPages({ ...art, pages: [a, {}] }, 3), null);
});

test("trusted original PDF binding is specific to artwork, round and page order", async () => {
  const key = reviewPdfKey("id", 3, art.pages);
  assert.notEqual(key, reviewPdfKey("other", 3, art.pages));
  assert.notEqual(key, reviewPdfKey("id", 4, art.pages));
  assert.notEqual(key, reviewPdfKey("id", 3, [a, b]));
  const bytes = Buffer.from("%PDF-unchanged");
  const result = await designOutput("id", 3, art.pages, async hash => hash === key ? bytes : null,
    async () => assert.fail("original should bypass rasterization"));
  assert.equal(result.kind, "original");
  assert.equal(result.bytes, bytes);
});

test("image proofs preserve all pages in order, fit legacy paper, and fail on missing or invalid images", async () => {
  const image = (page: Page) => sharp({ create: { width: page.w, height: page.h, channels: 3, background: "navy" } });
  const missing = async () => null;
  const result = await designOutput("id", 3, art.pages, missing, page =>
    page.key === a.key ? image(a).jpeg().toBuffer() : image(b).png().toBuffer());
  const pdf = await PDFDocument.load(result.bytes);
  assert.equal(result.kind, "proof");
  assert.deepEqual(pdf.getPages().map(page => page.getSize()), [{ width: 612, height: 792 }, { width: 432, height: 288 }]);
  assert.ok(pdf.getPages().every(page => (page.node.Annots()?.size() ?? 0) === 0));
  await assert.rejects(designOutput("id", 3, art.pages, missing, () => image(b).webp().toBuffer()), /changed/);
  await assert.rejects(designOutput("id", 3, [{ ...b, key: "design-review/../other" }], missing), /Invalid review page/);
});

test("staff-only PDF handler never exposes notes or substitutes the latest for a missing round", async () => {
  const code = ts.transpileModule(readFileSync("src/app/api/workspace/design-review/[id]/output/route.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  let staff = false, reads = 0;
  const mocks: Record<string, unknown> = {
    "@/lib/auth": { requireRole: async (role: string) => staff && role === "instructor" },
    "@/lib/prisma": { prisma: { designArtwork: { findUnique: async ({ select }: { select: object }) => {
      reads++;
      assert.deepEqual(Object.keys(select).sort(), ["id", "pages", "round", "title", "versions"]);
      return art;
    } } } },
    "@/lib/design-review/output": { outputPages, designOutput: async (_: string, round: number, pages: Page[]) => {
      if (round === 3) throw Error("file unavailable");
      assert.deepEqual(pages, [a]);
      return { kind: "proof", bytes: Buffer.from("%PDF-clean") };
    } },
  };
  const api = {} as typeof import("../../src/app/api/workspace/design-review/[id]/output/route");
  new Function("require", "exports", code)((name: string) => mocks[name], api);
  const get = (value: string) => api.GET(new Request("https://review.test/output?round=" + value), { params: Promise.resolve({ id: "id" }) });
  assert.equal((await get("1")).status, 403);
  staff = true;
  for (const bad of ["", "-1", "1.1", "0", "1other"]) assert.equal((await get(bad)).status, 400);
  assert.equal(reads, 0);
  assert.equal((await get("2")).status, 404);
  assert.equal((await get("3")).status, 502);
  const response = await get("1");
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="Brochure-2026-R1-proof.pdf"');
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(await response.text(), "%PDF-clean");
});
