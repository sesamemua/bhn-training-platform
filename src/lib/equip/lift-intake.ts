import { randomUUID } from "node:crypto";
import { GetObjectCommand } from "@aws-sdk/client-s3";
import { z } from "zod";
import { PDFDocument, PDFName, PDFDict, PDFArray, PDFStream } from "pdf-lib";
import { prisma } from "@/lib/prisma";
import { putR2Object, deleteR2ObjectByUrl, r2, R2_BUCKET } from "@/lib/r2";
import { mailConfigured, sendMail } from "@/lib/mail";
import { absolute } from "@/lib/notify/email";
import { draftExpiresAt, isExpiredDraft } from "./draft-expiry";
import { formatDeadlineEastern } from "./deadlines";
import { issueLiftLink, liftConfigured, sealDeck, readDeck, type LiftIdentity } from "./lift-private";
import { liftReceiptSections } from "./lift-receipt";
import { notifyEquipSubmission } from "./submission-alert";
import { buildEquipApplicationPacket } from "./venture-connect-packet";
import { acceptingLift, liftWindow } from "./lift-window";
import { LIFT_PATH, LIFT_INTENT, liftFields, validatePublicLift } from "./lift-prescreen";
import { equipDateError } from "./calendar-dates";
import type { EquipDocument, VentureLiftFormData } from "./types";

export class LiftError extends Error {
  constructor(message: string, readonly status = 400, readonly details: string[] = []) { super(message); }
}
const closed = () => new LiftError("Round 8 pre-screening is closed.", 409);
const stale = () => new LiftError("This draft changed. Reload it before continuing.", 409);
const unavailable = () => new LiftError("This link is unavailable. Request a new link.", 404);

const select = {
  id: true, applicantName: true, applicantEmail: true, updatedAt: true, status: true, submittedAt: true,
  formData: true, documents: true, draftNoticeSentAt: true, reviewerNote: true,
} as const;

export async function requestLiftLink(name: string, email: string) {
  const window = await liftWindow();
  const now = new Date();
  if (!window || !acceptingLift(window, now)) throw closed();
  if (!mailConfigured() || !liftConfigured()) throw new LiftError("Private links are unavailable. Please contact EQUIP.", 503);
  // Look up only this stream's verified, accountless applications. Never
  // return an email match, an application ID or an access token to the caller.
  const previous = await prisma.equipApplication.findFirst({
    where: {
      userId: null, publicToken: null, stream: "venture_lift", applicationStage: "pre_screen",
      formData: { path: ["_lift", "window"], equals: window.id }, applicantEmail: email,
    }, select, orderBy: { updatedAt: "desc" },
  });
  const app = previous && !isExpiredDraft(previous, now) ? previous : null;
  const token = await issueLiftLink({ email, name, window: window.id, id: app?.id ?? randomUUID(), create: !app }, now);
  const link = absolute(LIFT_PATH) + "#access=" + token;
  await sendMail({
    to: email, subject: `VentureLift Round 8 | Private pre-screening link | ${app?.applicantName || name}`,
    text: `Your private link to the BioHubNet VentureLift pre-screening form:\n\n${link}\n\nThis link expires in 24 hours. Do not forward it. To return later, request a new link with the same institutional email. Drafts are kept for 14 days from first opening. Submit before ${formatDeadlineEastern(window.until)}. Full applications are by invitation only.\n\nIf you did not request this link, you can ignore this message.`,
  });
}

export const MAX_DECK = 10 * 1024 * 1024;
export async function prepareDeck(id: string, file: File) {
  if (!file.size || file.size > MAX_DECK || !/\.pdf$/i.test(file.name) || file.type !== "application/pdf") {
    throw new LiftError("Choose a PDF pitch deck up to 10 MB.");
  }
  const pdf = new Uint8Array(await file.arrayBuffer());
  try {
    if (Buffer.from(pdf.subarray(0, 5)).toString() !== "%PDF-") throw new Error();
    const doc = await PDFDocument.load(pdf, { throwOnInvalidObject: true });
    if (!doc.getPageCount() || doc.getPageCount() > 150) throw new Error();
    const inspect = (object: unknown): void => {
      if (object instanceof PDFStream) inspect(object.dict);
      if (object instanceof PDFArray) object.asArray().forEach(inspect);
      if (object instanceof PDFDict) for (const [k, v] of object.entries()) { inspect(k); inspect(v); }
      if (object instanceof PDFName && /^(JS|JavaScript|Launch|EmbeddedFile|RichMedia|SubmitForm|ImportData|AA|XFA)$/i.test(object.decodeText())) throw new Error();
    };
    for (const [, obj] of doc.context.enumerateIndirectObjects()) inspect(obj);
  } catch { throw new LiftError("Use a readable, unencrypted PDF with no scripts or embedded files (up to 150 pages)."); }
  const key = `equip/${id}/pitch_deck/${randomUUID()}.vl8`;
  const deck: EquipDocument = {
    key, name: file.name.slice(0, -4).replace(/[^a-zA-Z0-9 ._-]/g, "_").slice(0, 140) + ".pdf",
    size: file.size, kind: "pitch_deck", contentType: "application/pdf", uploadedAt: new Date().toISOString(),
  };
  return { deck, ciphertext: sealDeck(id, key, pdf) };
}

const stored = liftFields.extend({ _lift: z.object({ window: z.string() }) });
export const operation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open") }).strict(),
  z.object({ action: z.literal("save"), revision: z.string(), fields: liftFields }).strict(),
  z.object({ action: z.literal("submit"), revision: z.string(), fields: liftFields, consent: z.boolean() }).strict(),
  z.object({ action: z.literal("remove"), revision: z.string() }).strict(),
]);
type Action = z.infer<typeof operation> | { action: "upload"; revision: string; file: File };

const whereFor = (who: LiftIdentity) => ({
  id: who.id, userId: null, publicToken: null, stream: "venture_lift", applicantEmail: who.email, applicationStage: "pre_screen",
});

async function sendLiftReceipt(who: LiftIdentity, fields: VentureLiftFormData, signedAt: Date, deck?: EquipDocument) {
  const sections = liftReceiptSections(fields, signedAt);
  const summary = sections.map(section => [section.heading, ...section.rows.map(r => r.label + ": " + r.value)].join("\n")).join("\n\n");
  const packet = await buildEquipApplicationPacket({
    applicationId: who.id, submittedAt: signedAt, applicantName: fields.fullName,
    title: "VentureLift Round 8", subject: "VentureLift pre-screening application",
    filenamePrefix: "VentureLift-Pre-screening", sections, documents: deck ? [deck] : [],
  }, async doc => {
    if (!r2 || doc.kind !== "pitch_deck" || !doc.key.startsWith(`equip/${who.id}/pitch_deck/`) ||
        !doc.key.endsWith(".vl8") || doc.size > MAX_DECK) throw new Error("Unavailable deck");
    const { Body } = await r2.send(new GetObjectCommand({ Bucket: R2_BUCKET, Key: doc.key }));
    if (!Body) throw new Error("Unavailable deck");
    return readDeck(who.id, doc.key, await Body.transformToByteArray());
  }).catch(() => {
    console.error("[venture-lift] Unable to generate submission PDF; using text copy");
    return null;
  });
  const intro = "BioHubNet has received your VentureLift pre-screening form. Our team will review it and contact you about next steps. Full applications are by invitation only. This is not a funding decision.";
  const copy = packet
    ? (deck ? "Your submitted application and pitch deck are attached in one PDF." : "Your submitted application is attached as a PDF.")
    : "Your answers are below. We could not attach the PDF. Contact EQUIP for a complete copy.";
  await sendMail({
    to: who.email, subject: `VentureLift Round 8 | Pre-screening received | ${fields.fullName}`,
    text: [intro, copy, "Application reference: " + who.id, summary, "Pitch deck: " + (deck?.name ?? "None")].join("\n\n"),
    attachments: packet ? [{ filename: packet.filename, content: packet.content, contentType: packet.contentType }] : [],
  });
  return packet ? "sent" : "text";
}

export async function useLift(who: LiftIdentity, op: Action) {
  let attached: EquipDocument | undefined;
  let old: string | undefined;
  if (op.action === "upload") {
    const window = await liftWindow();
    if (window?.id !== who.window || !acceptingLift(window, new Date())) throw closed();
    const draft = await prisma.equipApplication.findFirst({ where: whereFor(who), select });
    if (!draft || isExpiredDraft(draft) || !["draft", "info_requested"].includes(draft.status) ||
      draft.updatedAt.toISOString() !== op.revision) throw stale();
    const { deck, ciphertext } = await prepareDeck(who.id, op.file);
    await putR2Object(deck.key, ciphertext, "application/octet-stream");
    attached = deck;
  }

  const { receipt, ...result } = await prisma.$transaction(async tx => {
    const window = await liftWindow(tx);
    if (window?.id !== who.window || !acceptingLift(window, new Date())) throw closed();
    const where = whereFor(who);
    let app = await tx.equipApplication.findFirst({ where, select });
    if (op.action === "open" && who.create && !app) {
      // A token replay never starts another draft. Concurrent requests for
      // a fresh link also converge on the same application.
      const existing = await tx.equipApplication.findFirst({ where: {
        ...where, id: { not: who.id }, formData: { path: ["_lift", "window"], equals: who.window },
      }, select, orderBy: { updatedAt: "desc" } });
      if (existing && !isExpiredDraft(existing)) throw new LiftError("A newer application exists. Request a fresh link.", 409);
      app = await tx.equipApplication.create({ data: {
        ...where, applicantName: who.name, status: "draft", draftNoticeSentAt: new Date(),
        formData: { fullName: who.name, institutionalEmail: who.email, _lift: { window: who.window, round: 8 } },
      }, select });
    }
    if (!app || isExpiredDraft(app)) throw unavailable();
    const parsed = stored.safeParse(app.formData);
    if (!parsed.success || parsed.data._lift.window !== who.window) throw unavailable();
    const { _lift, ...saved } = parsed.data;
    const editable = app.status === "draft" || app.status === "info_requested";
    const docs = app.documents as unknown as EquipDocument[];
    if (op.action === "open") {
      return {
        revision: app.updatedAt.toISOString(), status: app.status,
        ...(editable ? { fields: saved, email: who.email, fileName: docs[0]?.name ?? null,
          expiresAt: app.status === "draft" && app.draftNoticeSentAt ? draftExpiresAt(app.draftNoticeSentAt).toISOString() : null,
          feedback: app.status === "info_requested" ? app.reviewerNote : null } : {}),
      };
    }
    if (!editable || op.revision !== app.updatedAt.toISOString()) throw stale();
    const now = new Date();
    const submit = op.action === "submit";
    const fields = "fields" in op ? op.fields : saved;
    if (fields.institutionalEmail !== who.email) throw new LiftError("Use the verified institutional email.");
    if (op.action === "save") {
      const dateError = equipDateError(fields);
      if (dateError) throw new LiftError(dateError);
    }
    if (submit) {
      const errors = validatePublicLift(fields, op.consent, now);
      if (errors.length) throw new LiftError("Check the required fields.", 400, errors);
    }
    const replacing = op.action === "remove" || op.action === "upload";
    if (replacing) old = docs[0]?.key;
    const updatedAt = new Date(Math.max(+now, +app.updatedAt + 1));
    if (!acceptingLift(window, new Date())) throw closed();
    const updated = await tx.equipApplication.updateMany({
      where: { ...where, updatedAt: app.updatedAt, status: app.status },
      data: {
        updatedAt, applicantName: fields.fullName || app.applicantName, applicantType: fields.currentRole === "grad_student" ? "grad" : fields.currentRole,
        institution: "other", institutionOther: fields.institutionAffiliation || null,
        formData: { ...fields, _lift: { window: _lift.window, round: 8,
          ...(submit ? { declaration: LIFT_INTENT, signedAt: now.toISOString() } : {}) } },
        ...(replacing ? { documents: attached ? [{ ...attached }] : [] } : {}),
        ...(submit ? { status: "submitted", submittedAt: app.submittedAt ?? now } : {}),
      },
    });
    if (updated.count !== 1) throw stale();
    // Capture this exact submission, not a later edit. Never return its private key to the browser.
    return { revision: updatedAt.toISOString(), status: submit ? "submitted" : app.status,
      receipt: submit ? { signedAt: now, deck: docs[0], resubmitted: app.status === "info_requested" } : undefined,
      fileName: replacing ? attached?.name ?? null : docs[0]?.name ?? null };
  }, { isolationLevel: "Serializable" }).catch(async e => {
    if (attached) await deleteR2ObjectByUrl(attached.key).catch(() => {});
    if (e?.code === "P2034" || e?.code === "P2002") throw stale();
    throw e;
  });
  if (old) await deleteR2ObjectByUrl(old).catch(() => {});
  if (op.action === "submit" && receipt) {
    await notifyEquipSubmission({
      id: who.id, stream: "venture_lift", stage: "pre_screen",
      applicantName: op.fields.fullName || who.name, resubmitted: receipt.resubmitted,
    });
    const receiptStatus = await sendLiftReceipt(who, op.fields, receipt.signedAt, receipt.deck).catch(() => {
      console.error("[venture-lift] Submission saved but receipt delivery failed");
      return "failed";
    });
    return { ...result, receiptStatus };
  }
  return result;
}
