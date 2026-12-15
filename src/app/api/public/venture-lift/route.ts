import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { limited, callerIp } from "@/lib/eligibility/limit";
import { absolute } from "@/lib/notify/email";
import { liftAccess } from "@/lib/equip/lift-prescreen";
import { readLiftLink } from "@/lib/equip/lift-private";
import { LiftError, MAX_DECK, operation, requestLiftLink, useLift } from "@/lib/equip/lift-intake";

export const runtime = "nodejs";
function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(req: Request) {
  try {
    const origin = req.headers.get("origin");
    if (origin && origin !== new URL(absolute("/")).origin) return reply({ error: "Invalid origin." }, 403);
    const ip = callerIp(req.headers);
    const now = Date.now();
    const busy = () => reply({ error: "Please wait before trying again." }, 429);
    if (limited("lift8", ip, 60000, 180, now)) return busy();
    const type = req.headers.get("content-type") || "";
    const upload = type.startsWith("multipart/form-data");
    if (!upload && !type.startsWith("application/json")) return reply({ error: "Invalid format." }, 415);
    const limit = upload ? MAX_DECK + 16384 : 131072;
    const length = Number(req.headers.get("content-length"));
    if (length > limit) return reply({ error: "File or input too large." }, 413);
    const auth = req.headers.get("authorization");
    const who = auth?.startsWith("Bearer ") ? await readLiftLink(auth.slice(7), new Date(now)) : null;
    const unauthorized = () => reply({ error: "Request a fresh private link to continue." }, 401);
    if (!who && (upload || auth)) return unauthorized();
    if (!req.body) return reply({ error: "Missing input." }, 400);
    const reader = req.body.getReader();
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        return reply({ error: "File or input too large." }, 413);
      }
      chunks.push(value);
    }
    const body = new Response(Buffer.concat(chunks), { headers: { "Content-Type": type } });
    if (upload && who) {
      if (limited("lift8-deck", who.id, 60000, 6, now)) return busy();
      const form = await body.formData().catch(() => null);
      const file = form?.get("file");
      const revision = form?.get("revision");
      if (!(file instanceof File) || typeof revision !== "string" || form?.getAll("file").length !== 1) {
        return reply({ error: "Choose one PDF." }, 400);
      }
      return reply(await useLift(who, { action: "upload", file, revision }));
    }
    const input = await body.json().catch(() => null);
    if (!who) {
      if (input?.action !== "access") return unauthorized();
      const { action: _, ...fields } = input;
      const parsed = liftAccess.safeParse(fields);
      if (!parsed.success) return reply({ error: "Enter your full name and institutional email." }, 400);
      const { email, name } = parsed.data;
      if (limited("lift8-access", ip, 600000, 15, now) ||
          limited("lift8-recipient", createHash("sha256").update(email).digest("hex"), 600000, 3, now)) return busy();
      await requestLiftLink(name, email);
      return reply({ ok: true });
    }
    const parsed = operation.safeParse(input);
    if (!parsed.success) return reply({ error: "Check the fields and their lengths." }, 400);
    return reply(await useLift(who, parsed.data));
  } catch (e) {
    if (e instanceof LiftError) return reply({ error: e.message, details: e.details }, e.status);
    return reply({ error: "VentureLift is temporarily unavailable. Please try again." }, 503);
  }
}
