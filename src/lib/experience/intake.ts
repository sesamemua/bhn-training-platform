import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { mailConfigured } from "@/lib/mail";
import { pathFor, streams, type Stream } from "./applications";

import { readRound, scheduleKey, within, type Round } from "./rounds";

// Legacy operations-configured windows remain available until a dashboard round is saved.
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

export function deliveryReady() {
  return (
    (process.env.BHN_EXPERIENCE_MAIL_SECRET?.length ?? 0) >= 32 &&
    ((process.env.BHN_EXPERIENCE_DELIVERY === "smtp" && mailConfigured()) ||
      (process.env.NODE_ENV === "test" && process.env.BHN_EXPERIENCE_DELIVERY === "fixture"))
  );
}

export async function intake(stream: Stream, db: Prisma.TransactionClient = prisma, now = Date.now()) {
  const closed = {
    checkedAt: now,
    cycle: "",
    key: "",
    open: false,
    /** Listed as open to the public. `open` also covers staff testing. */
    listed: false,
    testing: false,
    ready: false,
    enabled: false,
    expansion: false,
    schedule: null as (Round & { version: string }) | null,
    unavailable: false,
  };
  let schedule;
  try {
    schedule = await readRound(db, stream);
  } catch {
    return { ...closed, unavailable: true };
  }
  if (schedule) {
    const ready = deliveryReady() && within(schedule, now);
    return {
      ...closed,
      schedule,
      cycle: "new-round-" + schedule.round,
      key: scheduleKey(stream),
      ready,
      enabled: schedule.enabled,
      testing: !!schedule.testing,
      open: ready && (schedule.enabled || !!schedule.testing),
      listed: ready && schedule.enabled,
    };
  }
  const w = windowFor(stream);
  if (!w) return closed;
  const row = await db.platformSetting.findUnique({ where: { key: w.key }, select: { value: true } });
  const ready = deliveryReady() && within(w, now);
  return {
    ...closed,
    enabled: row?.value === "open",
    cycle: w.cycle,
    key: w.key,
    ready,
    open: ready && row?.value === "open",
    listed: ready && row?.value === "open",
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
            open: (await intake(stream)).listed,
            url: "https://portal.biohubnet.ca" + pathFor(stream),
          },
        ] as const,
    ),
  );
  return { version: 1, streams: Object.fromEntries(entries) };
}

/** Set by the hidden test entrance; only lets this browser see the form while staff testing is on. */
export const testerCookie = "__Host-exp-tester";
