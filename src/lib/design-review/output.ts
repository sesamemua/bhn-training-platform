import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { r2, R2_BUCKET, r2KeyFromPublicUrl } from "@/lib/r2";
import { MAX_PAGE_BYTES, PagesSchema, type Page } from "./types";
import { designVersions } from "./versions";

type Artwork = { id: string; round: number; pages: unknown; versions: unknown };

export function outputPages(art: Artwork, round: number) {
  const saved = round === art.round ? art.pages : round < art.round
    ? designVersions(art.versions).find(v => v.round === round)?.pages : null;
  const parsed = PagesSchema.safeParse(saved);
  return parsed.success ? parsed.data : null;
}

// A trusted print file, when available, is pinned to one immutable set of pages.
// Never derive a path from an uploaded filename or use a different round's file.
export function reviewPdfKey(id: string, round: number, pages: Page[]) {
  return createHash("sha256").update(JSON.stringify([id, round, pages.map(p => p.key)])).digest("hex");
}

async function originalPdf(key: string) {
  const root = process.env.DESIGN_REVIEW_PDF_DIR || "/srv/portal/shared/review-pdfs";
  try {
    const pdf = await readFile(join(root, key + ".pdf"));
    if (pdf.subarray(0, 5).toString() !== "%PDF-") throw new Error("Invalid review PDF");
    return pdf;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function pageImage(page: Page) {
  // Only access the stored design object, never fetch a URL provided by the client.
  if (!r2 || !/^design-review\/[a-zA-Z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(page.key)
    || r2KeyFromPublicUrl(page.url) !== page.key) throw new Error("Invalid review page");
  const object = await r2.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: page.key }),
    { abortSignal: AbortSignal.timeout(15000) });
  if (!object.Body || !object.ContentLength || object.ContentLength > MAX_PAGE_BYTES) {
    if (object.Body && "destroy" in object.Body) object.Body.destroy();
    throw new Error("Invalid image size");
  }
  return Buffer.from(await object.Body.transformToByteArray());
}

export async function designOutput(id: string, round: number, pages: Page[],
  readOriginal = originalPdf, readPage = pageImage) {
  const original = await readOriginal(reviewPdfKey(id, round, pages));
  if (original) return { bytes: original, kind: "original" as const };

  // Legacy designs and images have no physical page size. Fit them to Letter
  // without stretching or cropping, using one page per reviewed image.
  const pdf = await PDFDocument.create();
  for (const page of pages) {
    const bytes = await readPage(page);
    const source = sharp(bytes, { limitInputPixels: 24000000 });
    const { width, height, format } = await source.metadata();
    if (width !== page.w || height !== page.h) throw new Error("Review image changed");
    const picture = await pdf.embedJpg(format === "jpeg" ? bytes :
      await source.flatten({ background: "white" }).jpeg({ quality: 95, chromaSubsampling: "4:4:4" }).toBuffer());
    const [w, h] = page.paper ?? (width > height ? [792, 612] : [612, 792]);
    const size = picture.scaleToFit(w, h);
    pdf.addPage([w, h]).drawImage(picture, { ...size, x: (w - size.width) / 2, y: (h - size.height) / 2 });
  }
  return { bytes: await pdf.save(), kind: "proof" as const };
}
