import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pathFor, streams } from "@/lib/experience/applications";
import { intake } from "@/lib/experience/intake";
import { AccessError, issueLink, mailboxCookie, redeem } from "@/lib/experience/mailbox";
import { signingOperation } from "@/lib/experience/signing";

export const dynamic = "force-dynamic";
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};
// The fragment never reaches access logs. No layout, analytics or third-party assets on this document.
export function GET() {
  const nonce = randomBytes(18).toString("base64");
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BioHubNet | Private access</title>
  <style nonce="${nonce}">body{font:1rem/1.55 system-ui;color:#163947;max-width:32rem;margin:12vh auto;padding:1.4rem}button{background:#175965;color:white;font:inherit;font-weight:600;border:0;border-radius:.45rem;padding:.7rem 1.2rem}</style></head>
  <body><strong>BioHubNet · EXPERIENCE</strong><h1>Private application access</h1>
  <p>Continue on this device. This one-use link does not sign or submit an application.</p>
  <button id="go">Continue securely</button><p role="status" id="result"></p>
  <script nonce="${nonce}">const token=location.hash.slice(1);history.replaceState(null,'',location.pathname);
  const button=document.getElementById('go');button.onclick=async()=>{button.disabled=true;
  try{const response=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json','X-BHN-Application':'v7'},body:JSON.stringify({kind:'redeem',token})});
  const data=await response.json();if(!response.ok||!data.path)throw Error();location.replace(data.path);}
  catch{document.getElementById('result').textContent='This link is unavailable. Request another link or ask the applicant to resend it.';}};</script></body></html>`,
    {
      headers: {
        ...privateHeaders,
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; connect-src 'self'; script-src 'nonce-" +
          nonce +
          "'; style-src 'nonce-" +
          nonce +
          "'",
      },
    },
  );
}

const schema = z.union([
  z.object({ kind: z.literal("redeem"), token: z.string().length(43) }).strict(),
  z
    .object({
      kind: z.literal("start"),
      stream: z.enum(streams),
      name: z.string().trim().min(1).max(200),
      email: z.email().max(254),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["code", "sign", "edit", "submit", "invite"]),
      stream: z.enum(streams),
      digest: z.string().regex(/^[a-f0-9]{64}$/),
      revision: z.number().int().positive(),
      role: z.enum(["home", "host"]).optional(),
      intent: z.boolean().optional(),
      code: z
        .string()
        .regex(/^\d{8}$/)
        .optional(),
      printed: z.string().trim().max(200).optional(),
    })
    .strict(),
]);

export async function POST(req: NextRequest) {
  const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: privateHeaders });
  if (req.headers.get("origin") !== req.nextUrl.origin || req.headers.get("x-bhn-application") !== "v7")
    return json({}, 403);
  const length = Number(req.headers.get("content-length"));
  if (!(length > 0 && length <= 4096)) return json({}, 413);
  const input = schema.safeParse(await req.json().catch(() => null));
  if (!input.success) return json({ error: "Check your details and try again." }, 400);
  const op = input.data;
  const ip = req.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || "unknown";
  try {
    if (op.kind === "redeem") {
      const { stream, session } = await redeem(op.token);
      const response = json({ path: pathFor(stream) });
      response.cookies.set(mailboxCookie(stream), session, {
        httpOnly: true,
        secure: true,
        sameSite: "strict",
        path: "/",
        maxAge: 5400,
      });
      return response;
    }
    if (op.kind === "start") {
      const gate = await intake(op.stream);
      if (!gate.open) return json({ error: "Applications are closed." }, 403);
      await issueLink(op.stream, gate.cycle, op.email, op.name, ip);
      return json({ message: "Check your email for a one-use link. It expires in 20 minutes." });
    }
    const session = req.cookies.get(mailboxCookie(op.stream))?.value;
    if (!session) return json({ error: "Request a fresh private link." }, 401);
    return json(await signingOperation(op.stream, session, op, ip));
  } catch (error) {
    if (error instanceof AccessError) return json({ error: error.message }, error.status);
    return json({ error: "Could not complete this request. Refresh before retrying." }, 503);
  }
}
