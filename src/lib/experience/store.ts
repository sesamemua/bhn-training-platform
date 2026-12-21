import { Prisma } from "@prisma/client";
import { isDeepStrictEqual } from "node:util";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { validatePublicEquipDocumentUpload } from "@/lib/equip/public-document-upload";
import {
  documents,
  holdText,
  internationalHold,
  isStream,
  requiresAttestation,
  type Answers,
  type Stream,
} from "./applications";
import { advanceAttestation, readAttestation } from "./attestation";
import { mailbox, ownerKey, emailOf } from "./mailbox";
import { intake } from "./intake";
import { draftExpired, draftLifetime, shortDraftLifetime } from "./draft-policy";
import { cleanAnswers, errorsFor } from "./validation";
import { listingKey, listingSlot, type Capture } from "./listing";
import { listingProof } from "./listing-proof";
import { quotePdf } from "./listing-pdf";

export class InvalidApplication extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

const metadata = z
  .object({
    cycle: z.string().min(1).max(60),
    revision: z.number().int().nonnegative(),
    action: z.enum(["save", "prepare"]),
    answers: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.string().max(12000)),
    remove: z.array(z.string().max(40)).max(6),
    quotedAt: z.number().int().min(1e12).max(9999999999999).optional(),
    capture: z
      .object({
        source: z.literal("web"),
        signature: z.string().regex(/^[a-f0-9]{64}$/),
        at: z.number().int().positive(),
      })
      .strict()
      .optional(),
  })
  .strict();
const conflict = "This draft has changed. Reload before continuing.";

async function readDocument(slot: string, file: File) {
  if (/attestation|\bstrac\b|risk[ _-]*assessment|mitigation[ _-]*plan/i.test(file.name))
    throw new InvalidApplication(holdText, 422);
  if (
    file.size > 5 * 1024 * 1024 ||
    file.type !== "application/pdf" ||
    !/\.pdf$/i.test(file.name) ||
    file.name.length > 180 ||
    /[\x00-\x1f/\\]/.test(file.name) ||
    validatePublicEquipDocumentUpload({
      kind: "letter",
      name: file.name,
      size: file.size,
      contentType: file.type,
      existingDocuments: [],
    })
  ) {
    throw new InvalidApplication("Use a PDF of up to 5 MB.");
  }
  const content = new Uint8Array(await file.arrayBuffer());
  try {
    if (Buffer.from(content.subarray(0, 5)).toString() !== "%PDF-") throw new Error();
    const pdf = await PDFDocument.load(content, { updateMetadata: false });
    if (!pdf.getPageCount()) throw new Error();
    if (slot === "cv" && pdf.getPageCount() > 2)
      throw new InvalidApplication("Your CV must not exceed two pages.");
  } catch (e) {
    if (e instanceof InvalidApplication) throw e;
    throw new InvalidApplication("Use a readable, unencrypted PDF.");
  }
  return { slot, name: file.name, content };
}

export async function persistApplication(stream: Stream, session: string, data: FormData) {
  const raw = data.get("metadata");
  if (typeof raw !== "string" || raw.length > 125000) throw new InvalidApplication("Invalid application.");
  let parsed;
  try {
    parsed = metadata.parse(JSON.parse(raw));
  } catch {
    throw new InvalidApplication("Check the application fields.");
  }
  const { cycle, action, revision, remove } = parsed;
  const gate = await intake(stream);
  if (!gate.open || gate.cycle !== cycle) throw new InvalidApplication("Applications are closed.", 403);
  const pass = await mailbox(stream, session);
  if (!pass || pass.scope !== "applicant" || pass.cycle !== cycle)
    throw new InvalidApplication("Request a new private link.", 403);
  const userId = ownerKey(stream, cycle, pass.email);
  const answers = cleanAnswers(stream, parsed.answers, gate.expansion);
  if (emailOf(answers.email) !== pass.email)
    throw new InvalidApplication("This tab belongs to another mailbox. Reopen the correct link.", 409);
  answers.email = pass.email;
  const slots = documents(stream, answers).map((d) => d.slot);
  const quote = listingKey(answers);
  let capture: Capture | undefined;
  const incoming = new Map<string, Awaited<ReturnType<typeof readDocument>>>();
  for (const [key, value] of data.entries()) {
    if (key === "metadata") continue;
    if (internationalHold(stream, answers, true)) throw new InvalidApplication(holdText);
    if (key === listingSlot) {
      const meta = parsed.capture;
      if (
        !quote ||
        !meta ||
        capture ||
        typeof value === "string" ||
        value.type !== "image/jpeg" ||
        value.size > 4 * 1024 * 1024 ||
        meta.at > Date.now() + 300000 ||
        meta.at < 1e12
      )
        throw new InvalidApplication("Check the listing and screenshot.");
      try {
        // Decode and re-encode only a bounded JPEG, without EXIF or appended bytes.
        const sharp = (await import("sharp")).default;
        const data = Buffer.from(await value.arrayBuffer());
        if (listingProof(userId, answers.listing, meta.at, data) !== meta.signature) throw new Error();
        if (data[0] !== 255 || data[1] !== 216) throw new Error();
        const image = await sharp(data, { limitInputPixels: 16000000 }).jpeg({ quality: 90 }).toBuffer();
        capture = { ...meta, jpeg: new Blob([Uint8Array.from(image)], { type: "image/jpeg" }) };
      } catch {
        throw new InvalidApplication("The listing image could not be verified. Retry capture.");
      }
      continue;
    }
    if (!slots.includes(key) || incoming.has(key) || typeof value === "string")
      throw new InvalidApplication("Unexpected document.");
    incoming.set(key, await readDocument(key, value));
  }
  const identity = { stream, cycle, userId };
  if (parsed.capture && !capture) throw new InvalidApplication("Retry the listing capture.");
  const prepare = action === "prepare";
  return prisma
    .$transaction(async (tx) => {
      // Serialize intake closure with writes, then check the clock again after processing uploads.
      await tx.$queryRaw`SELECT "key" FROM "PlatformSetting" WHERE "key" = ${gate.key} FOR SHARE`;
      const locked = await intake(stream, tx);
      if (!locked.open || locked.cycle !== cycle || locked.key !== gate.key)
        throw new InvalidApplication("Applications are closed.", 403);
      if (!(await mailbox(stream, session, tx))) throw new InvalidApplication("Session expired.", 403);
      const current = await tx.experienceApplication.findUnique({
        where: { userId_stream_cycle: identity },
        select: {
          id: true,
          status: true,
          revision: true,
          answers: true,
          submittedAt: true,
          draftExpiresAt: true,
          files: { select: { slot: true } },
        },
      });
      if (current && (current.submittedAt || draftExpired(current)))
        throw new InvalidApplication("This draft is no longer editable.", 403);
      if ((current && current.status !== "draft") || (current?.revision ?? 0) !== revision)
        throw new InvalidApplication(conflict, 409);
      const prior = current ? { ...identity, id: current.id, revision: current.revision } : null;
      const previousAnswers = current?.answers as Answers | undefined;
      const protectedPdf =
        prior &&
        previousAnswers &&
        requiresAttestation(stream, answers) &&
        isDeepStrictEqual(previousAnswers, answers)
          ? await readAttestation(tx, prior)
          : null;
      if ((incoming.size || prepare) && internationalHold(stream, answers, !!protectedPdf))
        throw new InvalidApplication(holdText, 422);
      if (protectedPdf && [...incoming.values()].some((file) => protectedPdf.equals(file.content)))
        throw new InvalidApplication(holdText, 422);
      const keep = (current?.files ?? [])
        .map((f) => f.slot)
        .filter((slot) => slots.includes(slot) && !remove.includes(slot));
      if (quote) {
        if (
          !capture &&
          !remove.includes(listingSlot) &&
          previousAnswers &&
          listingKey(previousAnswers) === quote &&
          current?.files.some((f) => f.slot === listingSlot)
        )
          keep.push(listingSlot);
        else {
          const now = Date.now();
          incoming.set(
            listingSlot,
            await quotePdf(stream, answers, capture, now, Math.min(now, parsed.quotedAt ?? now)),
          );
        }
      }
      if (prepare) {
        if (
          stream !== "mobility" &&
          new Set([pass.email, emailOf(answers.homeEmail), emailOf(answers.hostEmail)]).size !== 3
        )
          throw new InvalidApplication(
            "The applicant and both supervisors need different email addresses.",
            422,
          );
        const errors = errorsFor(
          stream,
          answers,
          [...keep, ...incoming.keys()],
          gate.expansion,
          !!protectedPdf,
        );
        if (Object.keys(errors).length) throw new InvalidApplication(Object.values(errors)[0], 422);
      }
      const values = {
        answers,
        status: prepare ? "signing" : "draft",
        submittedAt: null,
      };
      let id: string;
      if (current) {
        const update = await tx.experienceApplication.updateMany({
          where: {
            id: current.id,
            revision,
            status: "draft",
            submittedAt: null,
            OR: [{ draftExpiresAt: null }, { draftExpiresAt: { gt: new Date() } }],
          },
          data: {
            ...values,
            ...(stream === "short-term" && action === "save"
              ? { draftExpiresAt: new Date(Date.now() + shortDraftLifetime) }
              : {}),
            revision: { increment: 1 },
          },
        });
        if (update.count !== 1) throw new InvalidApplication(conflict, 409);
        if (prior && previousAnswers && requiresAttestation(stream, previousAnswers))
          await advanceAttestation(tx, prior, protectedPdf);
        id = current.id;
        await tx.experienceDocument.deleteMany({
          where: { applicationId: id, slot: { notIn: keep.filter((k) => !incoming.has(k)) } },
        });
      } else {
        const createdAt = new Date();
        id = (
          await tx.experienceApplication.create({
            data: { ...identity, ...values, createdAt,
              draftExpiresAt: new Date(+createdAt + (stream === "short-term" ? shortDraftLifetime : draftLifetime)) },
          })
        ).id;
      }
      if (incoming.size)
        await tx.experienceDocument.createMany({
          data: [...incoming.values()].map((doc) => ({ ...doc, applicationId: id })),
        });
      const saved = await tx.experienceApplication.findUniqueOrThrow({
        where: { id },
        select: {
          id: true,
          revision: true,
          status: true,
          draftExpiresAt: true,
          files: { select: { slot: true, name: true } },
        },
      });
      return { ...saved, attested: !!protectedPdf };
    })
    .catch((error) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
        throw new InvalidApplication(conflict, 409);
      throw error;
    });
}

export async function accessibleDocument(
  id: string,
  slot: string,
  session: string | undefined,
  admin: boolean,
) {
  if (!["homeLetter", "hostLetter", "proof", "cv", listingSlot].includes(slot)) return null;
  const app = await prisma.experienceApplication.findUnique({
    where: { id },
    select: { stream: true, userId: true, cycle: true, submittedAt: true, draftExpiresAt: true },
  });
  if (!app || !isStream(app.stream) || draftExpired(app)) return null;
  // Staff may open drafts too (R, 2026-12-18: "I need to see whatever people put in").
  if (!admin) {
    const pass = await mailbox(app.stream, session);
    if (
      !pass ||
      pass.scope !== "applicant" ||
      app.userId !== ownerKey(app.stream, pass.cycle, pass.email) ||
      (!app.submittedAt && !(await intake(app.stream)).open)
    )
      return null;
  }
  return prisma.experienceDocument.findUnique({
    where: { applicationId_slot: { applicationId: id, slot } },
    select: { content: true },
  });
}
