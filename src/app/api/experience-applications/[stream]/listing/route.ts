import { request } from "node:http";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { isStream } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";
import { within } from "@/lib/experience/rounds";
import { listingUrl } from "@/lib/experience/listing";
import { listingProof } from "@/lib/experience/listing-proof";
import {
  mailbox,
  mailboxCookie,
  ownerKey,
  validExperienceOrigin,
} from "@/lib/experience/mailbox";

const attempts = new Map<string, number>();
let reset = 0;
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const reject = (status: number) => new Response(null, { status, headers });

function capture(listing: string, signal: AbortSignal) {
  return new Promise<Buffer>((resolve, reject) => {
    const req = request(
      {
        socketPath: "/run/bhn-listing.sock",
        method: "POST",
        path: "/",
        signal: AbortSignal.any([signal, AbortSignal.timeout(19000)]),
      },
      (res) => {
        const parts: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (b: Buffer) => {
          size += b.length;
          if (size > 4194304) res.destroy(new Error());
          else parts.push(b);
        });
        res.on("end", () =>
          res.statusCode === 200 && size > 0
            ? resolve(Buffer.concat(parts))
            : reject(),
        );
      },
    );
    req.on("error", reject);
    req.end(listing);
  });
}

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ stream: string }> },
) {
  const { stream } = await ctx.params;
  if (!isStream(stream) || !validExperienceOrigin(req)) return reject(403);
  const n = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(n) || n < 1 || n > 50000) return reject(413);
  const parsed = z
    .object({ listing: listingUrl, test: z.boolean() })
    .strict()
    .safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reject(400);
  const { listing, test } = parsed.data;
  const gate = await intake(stream);
  let owner = "";
  if (test) {
    if (!gate.schedule || !within(gate.schedule, gate.checkedAt))
      return reject(403);
  } else {
    if (!gate.open) return reject(403);
    const pass = await mailbox(
      stream,
      req.cookies.get(mailboxCookie(stream))?.value,
    );
    if (!pass || pass.scope !== "applicant" || pass.cycle !== gate.cycle)
      return reject(403);
    owner = ownerKey(stream, pass.cycle, pass.email);
  }
  if (Date.now() >= reset) {
    attempts.clear();
    reset = Date.now() + 60000;
  }
  const key = owner || req.headers.get("x-real-ip") || "preview";
  const count = attempts.get(key) ?? 0;
  if (count >= 6 || attempts.size > 256) return reject(429);
  attempts.set(key, count + 1);
  try {
    const image = await capture(listing, req.signal);
    const at = Date.now();
    return new Response(Uint8Array.from(image), {
      headers: {
        ...headers,
        "Content-Type": "image/jpeg",
        "X-Captured-At": String(at),
        "X-Capture-Proof": test
          ? "preview"
          : listingProof(owner, listing, at, image),
      },
    });
  } catch {
    return reject(502);
  }
}
