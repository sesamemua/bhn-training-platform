import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { mailConfigured } from "@/lib/mail";
import { pathFor, streams, type Stream } from "./applications";

// Operations must separately configure a NEW cycle and a superadmin must then
// open that exact window. No legacy KE awardee or umbrella program switch applies.
const windowSchema = z
  .object({
    cycle: z
      .string()
      .regex(/^new-[a-z0-9-]{3,48}$/)
      .refine((s) => !/(?:round-?|r)0*6(?:-|$)/.test(s)),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
    expansion: z.boolean().default(false),
  })
  .strict()
  .refine((w) => Date.parse(w.startsAt) < Date.parse(w.endsAt));

export function windowFor(stream: Stream, raw = process.env.BHN_EXPERIENCE_WINDOWS) {
  if (!raw) return null;
  try {
    const w = windowSchema.parse(JSON.parse(raw)[stream]);
    const key = ["experience.v7", stream, w.cycle, w.startsAt, w.endsAt, w.expansion].join(".");
    return { ...w, key };
  } catch {
    return null;
  }
}

export async function intake(stream: Stream, db: Prisma.TransactionClient = prisma, now = Date.now()) {
  const w = windowFor(stream);
  if (!w) return { cycle: "", key: "", open: false, ready: false, expansion: false };
  const row = await db.platformSetting.findUnique({ where: { key: w.key }, select: { value: true } });
  const delivery =
    (process.env.BHN_EXPERIENCE_DELIVERY === "smtp" && mailConfigured()) ||
    (process.env.NODE_ENV === "test" && process.env.BHN_EXPERIENCE_DELIVERY === "fixture");
  const ready =
    delivery &&
    (process.env.BHN_EXPERIENCE_MAIL_SECRET?.length ?? 0) >= 32 &&
    Date.parse(w.startsAt) <= now &&
    now < Date.parse(w.endsAt);
  return {
    cycle: w.cycle,
    key: w.key,
    ready,
    open: ready && row?.value === "open",
    expansion: stream === "short-term" && w.expansion,
  };
}

export async function publicStatus() {
  const entries = await Promise.all(
    streams.map(
      async (stream) =>
        [
          stream,
          {
            open: (await intake(stream)).open,
            url: "https://portal.biohubnet.ca" + pathFor(stream),
          },
        ] as const,
    ),
  );
  return { version: 1, streams: Object.fromEntries(entries) };
}
