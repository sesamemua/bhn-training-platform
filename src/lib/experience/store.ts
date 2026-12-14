import { Prisma } from "@prisma/client";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { validatePublicEquipDocumentUpload } from "@/lib/equip/public-document-upload";
import { documents, holdText, internationalHold, type Stream } from "./applications";
import { intake } from "./intake";
import { cleanAnswers, errorsFor } from "./validation";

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
    action: z.enum(["save", "submit"]),
    answers: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/), z.string().max(12000)),
    remove: z.array(z.string().max(40)).max(6),
  })
  .strict();
const conflict = "This draft has changed. Reload before continuing.";

async function readDocument(slot: string, file: File) {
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

export async function persistApplication(stream: Stream, userId: string, data: FormData) {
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
  const answers = cleanAnswers(stream, parsed.answers, gate.expansion);
  const slots = documents(stream, answers).map((d) => d.slot);
  const incoming = new Map<string, Awaited<ReturnType<typeof readDocument>>>();
  for (const [key, value] of data.entries()) {
    if (key === "metadata") continue;
    if (internationalHold(stream, answers)) throw new InvalidApplication(holdText);
    if (!slots.includes(key) || incoming.has(key) || typeof value === "string")
      throw new InvalidApplication("Unexpected document.");
    incoming.set(key, await readDocument(key, value));
  }
  const identity = { stream, cycle, userId };
  const submit = action === "submit";
  return prisma
    .$transaction(async (tx) => {
      // Serialize intake closure with writes, then check the clock again after processing uploads.
      await tx.$queryRaw`SELECT "key" FROM "PlatformSetting" WHERE "key" = ${gate.key} FOR SHARE`;
      if (!(await intake(stream, tx)).open) throw new InvalidApplication("Applications are closed.", 403);
      const current = await tx.experienceApplication.findUnique({
        where: { userId_stream_cycle: identity },
        select: { id: true, status: true, revision: true, files: { select: { slot: true } } },
      });
      if ((current && current.status !== "draft") || (current?.revision ?? 0) !== revision)
        throw new InvalidApplication(conflict, 409);
      const keep = (current?.files ?? [])
        .map((f) => f.slot)
        .filter((slot) => slots.includes(slot) && !remove.includes(slot));
      if (submit) {
        const errors = errorsFor(stream, answers, [...keep, ...incoming.keys()], gate.expansion);
        if (Object.keys(errors).length) throw new InvalidApplication(Object.values(errors)[0], 422);
      }
      const values = {
        answers,
        status: submit ? "submitted" : "draft",
        submittedAt: submit ? new Date() : null,
      };
      let id: string;
      if (current) {
        const update = await tx.experienceApplication.updateMany({
          where: { id: current.id, revision, status: "draft" },
          data: { ...values, revision: { increment: 1 } },
        });
        if (update.count !== 1) throw new InvalidApplication(conflict, 409);
        id = current.id;
        await tx.experienceDocument.deleteMany({
          where: { applicationId: id, slot: { notIn: keep.filter((k) => !incoming.has(k)) } },
        });
      } else {
        id = (await tx.experienceApplication.create({ data: { ...identity, ...values } })).id;
      }
      if (incoming.size)
        await tx.experienceDocument.createMany({
          data: [...incoming.values()].map((doc) => ({ ...doc, applicationId: id })),
        });
      return tx.experienceApplication.findUniqueOrThrow({
        where: { id },
        select: { id: true, revision: true, status: true, files: { select: { slot: true, name: true } } },
      });
    })
    .catch((error) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
        throw new InvalidApplication(conflict, 409);
      throw error;
    });
}

export function accessibleDocument(id: string, slot: string, userId: string, admin: boolean) {
  return prisma.experienceDocument.findFirst({
    where: {
      applicationId: id,
      slot,
      application: { OR: [{ userId }, ...(admin ? [{ submittedAt: { not: null } }] : [])] },
    },
    select: { content: true },
  });
}
