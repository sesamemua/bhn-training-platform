import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, lstatSync } from "node:fs";
import { PDFArray, PDFDocument, PDFDict, PDFName, PDFStream } from "pdf-lib";
import { z } from "zod";
import type { ExperienceApplication, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { isStream, requiresAttestation, type Answers, type Stream } from "./applications";
import { AccessError, mailbox, openGate, ownerKey, keyed } from "./mailbox";
import { reviewAccess } from "./queue";

const config = z
  .object({
    key: z.string().regex(/^[a-f0-9]{64}$/),
    staff: z
      .array(z.string().regex(/^[a-zA-Z0-9_-]{8,80}$/))
      .length(3)
      .refine((ids) => new Set(ids).size === 3),
  })
  .strict();

// Provisioned separately from app secrets, the web root and database backups. Never accept a client-selected path.
function vault() {
  try {
    const path =
      process.env.NODE_ENV === "test"
        ? process.env.BHN_TEST_ATTESTATION_PATH
        : "/srv/portal/shared/experience-protected.json";
    if (!path) return null;
    const st = lstatSync(path);
    if (!st.isFile() || st.uid !== process.getuid?.() || (st.mode & 0o077) !== 0 || st.size > 1024)
      return null;
    return config.parse(JSON.parse(readFileSync(path, "utf8")));
  } catch {
    return null;
  }
}
export const vaultReady = () => !!vault();
export function restrictedStaff(user: { id: string; admin: boolean } | null) {
  return !!user?.admin && !!vault()?.staff.includes(user.id);
}

type Draft = Pick<ExperienceApplication, "id" | "userId" | "stream" | "cycle" | "revision">;
const aad = (app: Draft) =>
  Buffer.from(
    JSON.stringify(["BHN-KE-attestation-v1", app.id, app.stream, app.cycle, app.userId, app.revision]),
  );
const unavailable = () => new AccessError("Secure upload unavailable.", 503);
const invalid = () => new AccessError("Refresh the saved draft and try again.", 409);
function secret() {
  const v = vault();
  if (!v) throw unavailable();
  return Buffer.from(v.key, "hex");
}
function seal(app: Draft, pdf: Uint8Array) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(), iv);
  cipher.setAAD(aad(app));
  const encrypted = Buffer.concat([cipher.update(pdf), cipher.final()]);
  return new Uint8Array(Buffer.concat([iv, cipher.getAuthTag(), encrypted]));
}
export async function readAttestation(tx: Prisma.TransactionClient, app: Draft) {
  const item = await tx.experienceAttestation.findUnique({ where: { applicationId: app.id } });
  if (!item) return null;
  if (item.revision !== app.revision) throw invalid();
  try {
    const data = item.sealed;
    const cipher = createDecipheriv("aes-256-gcm", secret(), data.subarray(0, 12));
    cipher.setAAD(aad(app));
    cipher.setAuthTag(data.subarray(12, 28));
    return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]);
  } catch {
    throw unavailable();
  }
}

// Only reseal on a save/freeze of the identical answers. Edits invalidate the old attestation.
export async function advanceAttestation(
  tx: Prisma.TransactionClient,
  app: Draft,
  content: Uint8Array | null,
) {
  if (!content) {
    await tx.experienceAttestation.deleteMany({ where: { applicationId: app.id } });
    return;
  }
  const next = { ...app, revision: app.revision + 1 };
  await tx.experienceAttestation.update({
    where: { applicationId: app.id },
    data: { revision: next.revision, sealed: seal(next, content) },
  });
}

export const limit = 5 * 1024 * 1024;
const badPdf = () =>
  new AccessError("Use one readable, read-only PDF of up to 5 MB without embedded files.", 422);
export async function validateAttestation(data: Uint8Array) {
  if (
    data.length < 10 ||
    data.length > limit ||
    Buffer.from(data.subarray(0, 5)).toString() !== "%PDF-" ||
    !/%%EOF\s*$/.test(Buffer.from(data.subarray(-64)).toString("latin1"))
  )
    throw badPdf();
  try {
    const doc = await PDFDocument.load(data, { updateMetadata: false, throwOnInvalidObject: true });
    const forbidden = new Set([
      "JavaScript",
      "JS",
      "OpenAction",
      "AA",
      "Launch",
      "EmbeddedFiles",
      "EmbeddedFile",
      "FileAttachment",
      "RichMedia",
      "XFA",
      "SubmitForm",
      "ImportData",
      "GoToR",
    ]);
    // Include inline actions and stream dictionaries, before getForm can discard XFA.
    const pending = doc.context.enumerateIndirectObjects().map(([, obj]) => obj);
    while (pending.length) {
      const obj = pending.pop();
      if (obj instanceof PDFName && forbidden.has(obj.decodeText())) throw badPdf();
      if (obj instanceof PDFStream) pending.push(obj.dict);
      if (obj instanceof PDFDict) for (const [key, value] of obj.entries()) pending.push(key, value);
      if (obj instanceof PDFArray) for (const element of obj.asArray()) pending.push(element);
    }
    if (
      !doc.getPageCount() ||
      doc
        .getForm()
        .getFields()
        .some((field) => !field.isReadOnly())
    )
      throw badPdf();
  } catch {
    throw badPdf();
  }
}

export const uploadScope = (passId: string) => keyed("protected-draft", passId);
export type OwnerRequest = { stream: Stream; session: string; revision: number; scope: string };
export async function ownerDraft(req: OwnerRequest, tx: Prisma.TransactionClient = prisma) {
  const { stream, session, revision, scope } = req;
  if (stream === "mobility" || !vaultReady()) throw unavailable();
  const pass = await mailbox(stream, session, tx);
  if (!pass || pass.scope !== "applicant" || uploadScope(pass.id) !== scope)
    throw new AccessError("Private applicant link required.");
  const identity = { userId: ownerKey(stream, pass.cycle, pass.email), stream, cycle: pass.cycle };
  const app = await tx.experienceApplication.findUnique({ where: { userId_stream_cycle: identity } });
  if (!app || app.revision !== revision || !requiresAttestation(stream, app.answers as Answers))
    throw invalid();
  return app;
}

export async function uploadAttestation(req: OwnerRequest, data: Uint8Array) {
  await validateAttestation(data);
  return prisma.$transaction(async (tx) => {
    const app = await ownerDraft(req, tx);
    await openGate(tx, req.stream, app.cycle);
    const ordinary = await tx.experienceDocument.findMany({
      where: { applicationId: app.id },
      select: { content: true },
    });
    if (ordinary.some((doc) => Buffer.from(doc.content).equals(data))) throw badPdf();
    const revision = app.revision + 1;
    const changed = await tx.experienceApplication.updateMany({
      where: {
        id: app.id, status: "draft", submittedAt: null, revision: app.revision,
        OR: [{ draftExpiresAt: null }, { draftExpiresAt: { gt: new Date() } }],
      },
      data: { revision },
    });
    if (changed.count !== 1) throw invalid();
    const sealed = seal({ ...app, revision }, data);
    await tx.experienceAttestation.upsert({
      where: { applicationId: app.id },
      create: { applicationId: app.id, revision, sealed },
      update: { revision, sealed },
    });
    return { revision };
  });
}

export async function restrictedDownload(user: { id: string; admin: boolean }, id: string, stream: Stream) {
  if (!restrictedStaff(user)) throw new AccessError("Unavailable.");
  return prisma.$transaction(async (tx) => {
    const current = await tx.user.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, isActive: true, emailVerified: true, role: true },
    });
    if (!current?.isActive || !current.emailVerified || !["admin", "superadmin"].includes(current.role))
      throw new AccessError("Unavailable.");
    const app = await tx.experienceApplication.findFirst({
      where: { id, stream, submittedAt: { not: null } },
    });
    if (
      !app ||
      reviewAccess(app, current) === "conflict" ||
      !isStream(app.stream) ||
      !requiresAttestation(app.stream, app.answers as Answers)
    )
      throw new AccessError("Unavailable.");
    const content = await readAttestation(tx, app);
    if (!content) throw new AccessError("Unavailable.");
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "experience.restricted.download",
        targetType: "ExperienceAttestation",
        targetId: "restricted",
        detail: "Verified staff access",
      },
    });
    return content;
  });
}
