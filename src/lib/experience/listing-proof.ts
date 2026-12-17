import { createHash } from "node:crypto";
import { keyed } from "./mailbox";

export function listingProof(
  owner: string,
  url: string,
  at: number,
  image: Buffer,
) {
  return keyed(
    "listing-v1",
    owner,
    url.trim(),
    String(at),
    createHash("sha256").update(image).digest("hex"),
  );
}
