import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { checkPassword } from "@/lib/security/password-policy";

export const runtime = "nodejs";

/**
 * Forgot-password reset. The sign-in page's "Forgot?" step emails a 6-digit
 * code through /api/auth/send-code; this route takes that code plus a new
 * password and sets it. Same code rules as the "email-code" sign-in
 * provider (lib/auth.ts): newest unexpired code for the email, five tries,
 * single use. The client then signs in with the new password as usual, so
 * an authenticator code is still asked for when the account has one.
 */
const MAX_ATTEMPTS = 5;
const WRONG = "That code didn't work. Check it, or send a new one.";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; code?: string; password?: string };
  const email = (body.email ?? "").trim().toLowerCase();
  const code = (body.code ?? "").trim();
  const password = typeof body.password === "string" ? body.password : "";
  if (!email || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Enter your email and the 6-digit code from the email." }, { status: 400 });
  }

  const row = await prisma.loginCode.findFirst({
    where: { email, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  if (!row) return NextResponse.json({ error: "That code has expired. Send a new one." }, { status: 400 });
  if (row.attempts >= MAX_ATTEMPTS) {
    await prisma.loginCode.delete({ where: { id: row.id } }).catch(() => {});
    return NextResponse.json({ error: "Too many tries. Send a new code." }, { status: 429 });
  }
  const user = await prisma.user.findUnique({ where: { email } });
  const codeOk = await bcrypt.compare(code, row.codeHash);
  if (!codeOk || !user) {
    await prisma.loginCode.update({ where: { id: row.id }, data: { attempts: { increment: 1 } } }).catch(() => {});
    return NextResponse.json({ error: WRONG }, { status: 400 });
  }

  // Check the password only after the code, so the policy message never
  // tells a stranger anything about an account.
  const policy = checkPassword({ password, email: user.email, name: user.name });
  if (!policy.ok) return NextResponse.json({ error: policy.reason }, { status: 400 });

  await prisma.user.update({
    where: { id: user.id },
    data: {
      password: await bcrypt.hash(password, 12),
      passwordUpdatedAt: new Date(),
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
  await prisma.loginCode.deleteMany({ where: { email } }).catch(() => {});
  await prisma.auditLog.create({
    data: { actorId: user.id, action: "auth.password_reset", targetType: "user", targetId: user.id },
  }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
