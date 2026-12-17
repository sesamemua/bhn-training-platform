import { z } from "zod";
import type { Answers, FileInfo } from "./applications";

export const listingSlot = "listingSnapshot";
export const maxListing = 12000;
export const listingUrl = z
  .string()
  .max(maxListing)
  .pipe(z.httpUrl())
  .pipe(
    z.string().refine((value) => {
      const url = new URL(value);
      return !url.username && !url.password;
    }),
  );

export type Capture = { source: "web"; signature: string; at: number; jpeg: Blob };
export type QuoteFile = FileInfo & { preview?: File };

export function listingKey(a: Answers) {
  if (a.housing !== "Yes" || !listingUrl.safeParse(a.listing?.trim()).success) return "";
  return JSON.stringify([a.listing.trim(), a.estimate?.trim() || ""]);
}

export function quoteInfo(name: string) {
  const match = /^listing-(web|tab|upload|quote)-(\d{13})\.pdf$/.exec(name);
  if (!match) return null;
  return { source: match[1], at: Number(match[2]) };
}

export function quoteTime(ms: number) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    timeZoneName: "short",
  }).format(ms);
}
