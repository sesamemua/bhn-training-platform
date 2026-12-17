import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { Answers, Stream } from "./applications";
import { listingSlot, listingKey, type Capture } from "./listing";

export async function quotePdf(
  stream: Stream,
  answers: Answers,
  capture?: Capture,
  now = Date.now(),
  quotedAt = now,
) {
  if (!listingKey(answers)) throw new Error("Missing listing");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Courier);
  const at = capture?.at ?? quotedAt;
  const label =
    capture?.source === "tab" ? "Tab captured" : capture ? "Screenshot attached" : "Quote recorded";
  const stamp = new Date(at).toISOString();
  const amount = /^[1-9]\d{0,7}$/.test(answers.estimate?.trim())
    ? "CAD " + answers.estimate.trim()
    : "Not provided";
  let page = doc.addPage([612, 792]);
  page.drawText("BioHubNet   /   Accommodation quote", {
    x: 36,
    y: 737,
    size: 19,
    color: rgb(0.02, 0.24, 0.3),
  });
  page.drawText("Applicant estimate: " + amount + (stream === "short-term" ? " per stay" : " per month"), {
    x: 36,
    y: 701,
    size: 14,
  });
  page.drawText(label + ": " + stamp, { x: 36, y: 679, size: 11 });
  page.drawText("Snapshot saved: " + new Date(now).toISOString(), { x: 36, y: 661, size: 11 });
  page.drawText("Listing URL", { x: 36, y: 627, size: 12 });
  // No link previews or remote requests: the listing may carry private booking parameters.
  const url = answers.listing.trim().replace(/[^\x20-\x7e]+/gu, (s) => encodeURIComponent(s));
  let y = 607;
  for (let i = 0; i < url.length; i += 110) {
    if (y < 40) {
      page = doc.addPage([612, 792]);
      y = 748;
    }
    page.drawText(url.slice(i, i + 110), { x: 36, y, font, size: 8 });
    y -= 11;
  }
  if (capture) {
    const image = await doc.embedJpg(await capture.jpeg.arrayBuffer());
    const landscape = image.width > image.height;
    page = doc.addPage(landscape ? [792, 612] : [612, 792]);
    const size = image.scaleToFit(page.getWidth() - 48, page.getHeight() - 78);
    page.drawText(label + ": " + stamp, { x: 24, y: page.getHeight() - 32, size: 11 });
    page.drawImage(image, { x: 24, y: page.getHeight() - 54 - size.height, ...size });
  }
  return {
    slot: listingSlot,
    name: "listing-" + (capture?.source ?? "quote") + "-" + at + ".pdf",
    content: Uint8Array.from(await doc.save()),
  };
}
