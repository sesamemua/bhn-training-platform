import type { NextRequest } from "next/server";
import { AccessError, mailboxCookie, validExperienceOrigin } from "./mailbox";
import { intake } from "./intake";
import { isStream } from "./applications";
import { limit, vaultReady } from "./attestation";

export const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Referrer-Policy": "no-referrer",
};
export function failure(error: unknown) {
  if (error instanceof AccessError)
    return Response.json({ error: error.message }, { status: error.status, headers });
  return Response.json({ error: "Secure service unavailable." }, { status: 503, headers });
}
export function requestStream(req: NextRequest, stream: string) {
  if (!isStream(stream) || stream === "mobility") throw new AccessError("Unavailable.", 404);
  if (!validExperienceOrigin(req) || req.headers.has("content-encoding") || req.nextUrl.search)
    throw new AccessError("Unavailable.");
  if (!vaultReady()) throw new AccessError("Secure service unavailable.", 503);
  return stream;
}
export async function ownerRequest(req: NextRequest, raw: string) {
  const stream = requestStream(req, raw);
  if (!(await intake(stream)).open) throw new AccessError("Applications are closed.");
  const session = req.cookies.get(mailboxCookie(stream))?.value;
  if (!session) throw new AccessError("Private link required.", 401);
  const revision = Number(req.headers.get("x-bhn-revision"));
  const scope = req.headers.get("x-bhn-scope");
  if (!scope || !Number.isSafeInteger(revision) || revision < 1)
    throw new AccessError("Refresh the saved draft.", 409);
  return { session, stream, scope, revision };
}

export async function pdfBody(req: NextRequest) {
  const size = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(size) || size < 1 || size > limit)
    throw new AccessError("File size is invalid.", 413);
  if (
    req.headers.get("content-type") !== "application/pdf" ||
    req.headers.get("x-bhn-confirm") !== "signed" ||
    req.headers.has("content-disposition") ||
    !req.body
  )
    throw new AccessError("Confirm your signed PDF.", 422);
  const data = new Uint8Array(size);
  const reader = req.body.getReader();
  let offset = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (offset + value.byteLength > size) {
      await reader.cancel();
      throw new AccessError("File size is invalid.", 413);
    }
    data.set(value, offset);
    offset += value.byteLength;
  }
  if (offset !== size) throw new AccessError("File size is invalid.", 413);
  return data;
}
