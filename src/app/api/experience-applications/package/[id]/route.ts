import { actor } from "@/lib/experience/access";
import { isStream, type Answers } from "@/lib/experience/applications";
import { draftExpired } from "@/lib/experience/draft-policy";
import { applicationPackage } from "@/lib/experience/package-pdf";
import { prisma } from "@/lib/prisma";

// Staff only: the whole application, drafts included, as one PDF (R, 2026-12-18).
export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const user = await actor();
  if (!user?.admin) return new Response(null, { status: 404 });
  const { id } = await context.params;
  if (!/^[\w-]{1,64}$/.test(id)) return new Response(null, { status: 404 });
  const app = await prisma.experienceApplication.findUnique({
    where: { id },
    include: {
      files: { select: { slot: true, name: true, content: true } },
      signoffs: { select: { role: true, email: true, signedName: true, signedAt: true, revision: true } },
      attestation: { select: { revision: true } },
    },
  });
  if (!app || !isStream(app.stream) || draftExpired(app)) return new Response(null, { status: 404 });
  const bytes = await applicationPackage({
    ...app,
    stream: app.stream,
    answers: app.answers as Answers,
    files: app.files.map((f) => ({ ...f, content: new Uint8Array(f.content) })),
    attestation: app.attestation?.revision === app.revision,
  });
  await prisma.auditLog.create({
    data: {
      actorId: user.id,
      action: "experience.application.package",
      targetType: "ExperienceApplication",
      targetId: app.id,
      detail: "{}",
    },
  });
  const name = ((app.answers as Answers).name || "application").replace(/[^\w.-]+/g, "-").slice(0, 60);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'attachment; filename="' + name + "-" + app.stream + '.pdf"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox",
    },
  });
}
