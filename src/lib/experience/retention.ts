import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { streams, type Answers } from "./applications";

type Tx = Prisma.TransactionClient;
const due = (now: Date) => ({
  stream: { in: [...streams] },
  draftExpiresAt: { lte: now },
  status: { in: ["draft", "signing"] },
  submittedAt: null,
  reviewedBy: null,
  reviewedAt: null,
  reviewNote: null,
});

// Serialize with signing and final submission, and check eligibility again after waiting.
// No existing draft has an expiry unless it was created under this policy.
export const removeExpiredDraft = (tx: Tx, id: string, now: Date) => removeApplication(tx, id, due(now));

// Removes an application with its signatures, private links and files. Staff delete any
// application this way, drafts included, as on VentureConnect (R, 2026-12-18).
export async function removeApplication(
  tx: Tx,
  id: string,
  only: Prisma.ExperienceApplicationWhereInput = {},
) {
  await tx.$queryRaw`SELECT "id" FROM "ExperienceApplication" WHERE "id"=${id} FOR UPDATE`;
  const draft = await tx.experienceApplication.findFirst({
    where: { id, ...only },
    select: { stream: true, cycle: true, answers: true, signoffs: { select: { id: true } } },
  });
  if (!draft) return false;
  const { stream, cycle, answers, signoffs } = draft;
  const email = (answers as Answers)?.email;
  if (typeof email !== "string" || !email) throw new Error("Invalid draft identity.");
  // Save enforces the verified mailbox as answers.email. A supervisor may also
  // have their own application in this cycle, so only revoke their exact scopes.
  await tx.experiencePass.deleteMany({
    where: {
      stream,
      cycle,
      OR: [{ scope: "applicant", email }, { scope: { in: signoffs.map((row) => row.id) } }],
    },
  });
  await tx.experienceSignoff.deleteMany({ where: { applicationId: id } });
  // Both ordinary documents and the encrypted attestation cascade in PostgreSQL.
  await tx.experienceApplication.delete({ where: { id } });
  return { stream, cycle };
}

export async function purgeExpiredExperienceDrafts() {
  const now = new Date();
  let deleted = 0;
  let failed = 0;
  let cursor: string | undefined;
  for (;;) {
    const page: { id: string }[] = await prisma.experienceApplication.findMany({
      where: { ...due(now), ...(cursor && { id: { gt: cursor } }) },
      select: { id: true },
      orderBy: { id: "asc" },
      take: 50,
    });
    if (!page.length) break;
    for (const row of page) {
      try {
        if (await prisma.$transaction((tx) => removeExpiredDraft(tx, row.id, now))) deleted++;
      } catch {
        // A single failure must not delay other drafts or expose private data in cron logs.
        failed++;
      }
    }
    cursor = page[page.length - 1].id;
  }
  return { deleted, failed };
}
