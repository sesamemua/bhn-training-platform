import type { NextRequest } from "next/server";
import { ownerDraft, uploadAttestation } from "@/lib/experience/attestation";
import { failure, headers, ownerRequest, pdfBody } from "@/lib/experience/attestation-http";
import { AccessError } from "@/lib/experience/mailbox";

export const runtime = "nodejs";
export async function POST(req: NextRequest, { params }: { params: Promise<{ stream: string }> }) {
  try {
    const owner = await ownerRequest(req, (await params).stream);
    const app = await ownerDraft(owner);
    if (app.status !== "draft" || app.submittedAt)
      throw new AccessError("Only saved drafts may be changed.", 409);
    const result = await uploadAttestation(owner, await pdfBody(req));
    return Response.json(result, { headers });
  } catch (e) {
    return failure(e);
  }
}
