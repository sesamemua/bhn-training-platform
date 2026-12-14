import { actor } from "@/lib/experience/access";
import { accessibleDocument } from "@/lib/experience/store";
import { cookies } from "next/headers";
import { mailboxCookie } from "@/lib/experience/mailbox";
import { isStream } from "@/lib/experience/applications";
import { prisma } from "@/lib/prisma";

export async function GET(_: Request, context: { params: Promise<{ id: string; slot: string }> }) {
  const user = await actor();
  const { id, slot } = await context.params;
  if (!/^[a-zA-Z]+$/.test(slot)) return new Response(null, { status: 404 });
  const app = await prisma.experienceApplication.findUnique({ where: { id }, select: { stream: true } });
  if (!app || !isStream(app.stream)) return new Response(null, { status: 404 });
  const session = (await cookies()).get(mailboxCookie(app.stream))?.value;
  const file = await accessibleDocument(id, slot, session, user?.admin === true);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + slot + '.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
