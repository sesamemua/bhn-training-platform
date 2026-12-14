import type { NextRequest } from "next/server";
import { actor } from "@/lib/experience/access";
import { AccessError } from "@/lib/experience/mailbox";
import { prisma } from "@/lib/prisma";
import {
  ownerDraft,
  readAttestation,
  restrictedDownload,
  restrictedStaff,
} from "@/lib/experience/attestation";
import { failure, headers, ownerRequest, requestStream } from "@/lib/experience/attestation-http";

export const runtime = "nodejs";
export async function POST(req: NextRequest, { params }: { params: Promise<{ stream: string }> }) {
  try {
    const stream = requestStream(req, (await params).stream);
    let bytes;
    if (req.headers.get("x-bhn-role") === "staff") {
      const staff = await actor();
      if (!staff || !restrictedStaff(staff)) throw new AccessError("Unavailable.");
      if (
        req.headers.get("content-type") !== "application/json" ||
        Number(req.headers.get("content-length")) > 256 ||
        !req.headers.has("content-length")
      )
        throw new AccessError("Unavailable.");
      const body = await req.json();
      if (typeof body?.id !== "string" || !/^[a-z0-9_-]{1,80}$/i.test(body.id))
        throw new AccessError("Unavailable.");
      bytes = await restrictedDownload(staff, body.id, stream);
    } else {
      const owner = await ownerRequest(req, stream);
      bytes = await prisma.$transaction(async (tx) => readAttestation(tx, await ownerDraft(owner, tx)));
    }
    if (!bytes) throw new AccessError("Unavailable.", 404);
    return new Response(new Uint8Array(bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="attestation.pdf"',
      },
    });
  } catch (e) {
    return failure(e);
  }
}
