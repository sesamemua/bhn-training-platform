import { createHmac, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mail";
import { isStream, titles, type Stream } from "./applications";
import { intake } from "./intake";
import { draftDeadline, draftExpired, draftNotice } from "./draft-policy";
import { removeExpiredDraft } from "./retention";

export class AccessError extends Error {
  constructor(
    message: string,
    readonly status = 403,
  ) {
    super(message);
  }
}
export type Mail = (to: string, subject: string, text: string) => Promise<void>;
export const deliver: Mail = async (to, subject, text) => {
  if (process.env.BHN_EXPERIENCE_DELIVERY !== "smtp") throw new AccessError("Delivery unavailable.", 503);
  // No log, copies, tracking or organizational signature on private links and codes.
  await sendMail({ to, subject, text, signature: false });
};
export const mailboxCookie = (s: Stream) => "__Host-exp-" + s;
const minutes = (n: number) => new Date(Date.now() + n * 60000);
export const emailOf = (value: string) => value.trim().toLowerCase();
export function keyed(...parts: string[]) {
  const secret = process.env.BHN_EXPERIENCE_MAIL_SECRET;
  if (!secret || secret.length < 32) throw new AccessError("Access is unavailable.", 503);
  return createHmac("sha256", secret).update(JSON.stringify(parts)).digest("hex");
}
export const ownerKey = (s: Stream, cycle: string, email: string) =>
  "experience:" + keyed("owner", s, cycle, emailOf(email));
const opaque = () => randomBytes(32).toString("base64url");
const invalid = "This private link or session has expired. Request a new link.";
export const privateOrigin = "https://portal.biohubnet.ca";
// The reverse proxy terminates TLS; Next may see the loopback URL. Never trust a
// supplied Host or X-Forwarded-Host as the browser's allowed production origin.
export function validExperienceOrigin(req: { nextUrl: { origin: string }; headers: Headers }) {
  const expected = process.env.NODE_ENV === "production" ? privateOrigin : req.nextUrl.origin;
  return req.headers.get("origin") === expected && req.headers.get("x-bhn-application") === "v7";
}

export async function openGate(tx: Prisma.TransactionClient, s: Stream, cycle: string) {
  const gate = await intake(s, tx);
  if (!gate.open || gate.cycle !== cycle) throw new AccessError("Applications are closed.");
  await tx.$queryRaw`SELECT "key" FROM "PlatformSetting" WHERE "key"=${gate.key} FOR SHARE`;
  const locked = await intake(s, tx);
  if (!locked.open || locked.cycle !== cycle || locked.key !== gate.key) throw new AccessError("Applications are closed.");
  return locked;
}

async function grantTarget(
  tx: Prisma.TransactionClient,
  stream: Stream,
  { cycle, email, scope }: { cycle: string; email: string; scope: string },
) {
  const select = { id: true, draftExpiresAt: true, submittedAt: true } as const;
  if (scope === "applicant") {
    const userId = ownerKey(stream, cycle, email);
    return tx.experienceApplication.findUnique({
      where: { userId_stream_cycle: { stream, cycle, userId } },
      select,
    });
  }
  return tx.experienceApplication.findFirst({
    where: { stream, cycle, signoffs: { some: { id: scope, email } } },
    select,
  });
}

export async function issueLink(
  s: Stream,
  cycle: string,
  email: string,
  name: string,
  ip: string,
  mail: Mail = deliver,
  scope = "applicant",
) {
  email = emailOf(email);
  if (!z.email().max(254).safeParse(email).success || !name.trim() || name.length > 500)
    throw new AccessError("Enter your full name and email.", 400);
  const token = opaque(),
    ipHash = keyed("network", ip);
  const reminder = await prisma.$transaction(async (tx) => {
    await openGate(tx, s, cycle);
    // Both limits are transactionally reserved before any delivery, including failed sends.
    for (const value of [ipHash, keyed("address", email)]) {
      await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtextextended(${value},0))`;
    }
    const recent = { createdAt: { gt: minutes(-60) } };
    const count = await tx.experiencePass.count({ where: { ipHash, ...recent } });
    const addressed = await tx.experiencePass.findMany({
      where: { email, ...recent },
      select: { scope: true, createdAt: true },
    });
    if (
      count >= 40 ||
      addressed.length >= 8 ||
      addressed.some((r) => r.scope === scope && r.createdAt > minutes(-1))
    )
      throw new AccessError("Please wait before requesting another link.", 429);
    let app = await grantTarget(tx, s, { cycle, email, scope });
    if (app && draftExpired(app)) {
      // Starting again must not resurrect an expired draft before the nightly sweep.
      if (scope !== "applicant" || !(await removeExpiredDraft(tx, app.id, new Date())))
        throw new AccessError(invalid);
      app = null;
    }
    // Retire older unused links; do not revoke a signed-in applicant just because someone requests a link.
    await tx.experiencePass.updateMany({
      where: { stream: s, cycle, email, scope, verifiedAt: null, linkHash: { not: null } },
      data: { linkHash: null },
    });
    if (scope !== "applicant") {
      const target = await tx.experienceSignoff.findUnique({
        where: { id: scope },
        include: { application: true },
      });
      if (
        !target ||
        target.email !== email ||
        target.role === "applicant" ||
        target.signedAt ||
        target.application.stream !== s ||
        target.application.cycle !== cycle ||
        target.application.status !== "signing" ||
        target.revision !== target.application.revision
      )
        throw new AccessError(invalid);
    }
    await tx.experiencePass.create({
      data: {
        stream: s,
        cycle,
        email,
        name: name.trim(),
        scope,
        ipHash,
        linkHash: keyed("link", token),
        expiresAt: new Date(Math.min(minutes(20).getTime(), app?.draftExpiresAt?.getTime() ?? Infinity)),
      },
    });
    if (scope !== "applicant" || app?.submittedAt) return "";
    return app?.draftExpiresAt ? draftDeadline(app.draftExpiresAt.toISOString()) : !app ? draftNotice : "";
  });
  const task =
    scope === "applicant" ? "Start or resume your application" : "Review and countersign a placement";
  await mail(
    email,
    titles[s] + " | Private link",
    task +
      " with this one-use link. It expires in 20 minutes or when the draft expires, whichever comes first. Do not forward. Opening it does not sign or submit anything.\n\n" +
      (reminder ? reminder + "\n\n" : "") +
      privateOrigin +
      "/api/experience-applications/access#" +
      token +
      "\n\nIf you did not expect this request, ignore this email.",
  );
}

export async function redeem(token: string) {
  if (!/^[\w-]{43}$/.test(token)) throw new AccessError(invalid);
  const session = opaque();
  return prisma.$transaction(async (tx) => {
    const linkHash = keyed("link", token);
    const pass = await tx.experiencePass.findUnique({ where: { linkHash } });
    if (!pass || !isStream(pass.stream)) throw new AccessError(invalid);
    await openGate(tx, pass.stream, pass.cycle);
    const app = await grantTarget(tx, pass.stream, pass);
    if (app ? draftExpired(app) : pass.scope !== "applicant") throw new AccessError(invalid);
    const result = await tx.experiencePass.updateMany({
      where: { id: pass.id, linkHash, expiresAt: { gt: new Date() } },
      data: {
        verifiedAt: new Date(),
        linkHash: null,
        sessionHash: keyed("session", session),
        expiresAt: new Date(Math.min(minutes(90).getTime(), app?.draftExpiresAt?.getTime() ?? Infinity)),
      },
    });
    if (!result.count) throw new AccessError(invalid);
    return { stream: pass.stream, session };
  });
}

export async function mailbox(s: Stream, session: string | undefined, tx: Prisma.TransactionClient = prisma) {
  if (!session || !/^[\w-]{43}$/.test(session)) return null;
  const pass = await tx.experiencePass.findUnique({ where: { sessionHash: keyed("session", session) } });
  if (
    !pass?.verifiedAt ||
    pass.stream !== s ||
    pass.expiresAt <= new Date() ||
    (await intake(s, tx)).cycle !== pass.cycle
  )
    return null;
  const app = await grantTarget(tx, s, pass);
  if (app ? draftExpired(app) : pass.scope !== "applicant") return null;
  return pass;
}
