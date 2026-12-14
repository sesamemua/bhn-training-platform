import { NextRequest } from "next/server";
import { mailboxCookie } from "@/lib/experience/mailbox";
import { isStream } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";
import { InvalidApplication, persistApplication } from "@/lib/experience/store";

export async function POST(req: NextRequest, context: { params: Promise<{ stream: string }> }) {
  const { stream } = await context.params;
  if (!isStream(stream)) return new Response(null, { status: 404 });
  if (req.headers.get("origin") !== req.nextUrl.origin || req.headers.get("x-bhn-application") !== "v7")
    return new Response(null, { status: 403 });
  const session = req.cookies.get(mailboxCookie(stream))?.value;
  if (!session) return new Response(null, { status: 401 });
  if (!(await intake(stream)).open)
    return Response.json({ error: "Applications are closed." }, { status: 403 });
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1 || length > 27 * 1024 * 1024)
    return new Response(null, { status: 413 });
  const form = await req.formData().catch(() => null);
  if (!form) return new Response(null, { status: 400 });
  try {
    const result = await persistApplication(stream, session, form);
    return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (e) {
    if (e instanceof InvalidApplication) return Response.json({ error: e.message }, { status: e.status });
    return Response.json({ error: "Not saved. Please try again." }, { status: 500 });
  }
}
