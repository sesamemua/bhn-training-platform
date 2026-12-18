import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { torontoToUtc } from "@/lib/training-week/schedule-2026";
import { streams, type Stream } from "./applications";

export const scheduleKey = (stream: Stream) => "experience.round.v1." + stream;
export const roundSchema = z
  .object({
    round: z.number().int().min(7).max(9999),
    startsAt: z.iso.datetime(),
    endsAt: z.iso.datetime(),
    enabled: z.boolean(),
    // Staff testing (R, 2026-12-18): accepts applications through the hidden test link only;
    // the public form and biohubnet.ca still read as closed.
    testing: z.boolean().optional(),
  })
  .strict()
  .refine((w) => Date.parse(w.startsAt) < Date.parse(w.endsAt));
export type Round = z.infer<typeof roundSchema>;
export type WindowView = Pick<Round, "round" | "startsAt" | "endsAt">;

const zone = "America/Toronto";
export function torontoInput(value: string) {
  const d = new Date(value);
  return (
    d.toLocaleDateString("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" }) +
    "T" +
    d.toLocaleTimeString("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  );
}

export function displayDate(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(value));
}

export class ScheduleError extends Error {}
export function utcFromInput(value: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) || Number(value.slice(0, 4)) < 2000)
    throw new ScheduleError("Choose a valid date and time.");
  const [day, time] = value.split("T");
  const instant = torontoToUtc(day, time);
  const iso = instant.toISOString();
  if (
    torontoInput(iso) !== value ||
    [-1, 1].some((h) => torontoInput(new Date(instant.getTime() + h * 3600000).toISOString()) === value)
  )
    throw new ScheduleError("Choose a valid, unambiguous Toronto time. Check the clock change.");
  return iso;
}

export const cycleName = (cycle: string) => cycle.replace(/^new-round-(\d+)$/, "Round $1");
export const within = (w: Pick<Round, "startsAt" | "endsAt">, now: number) =>
  Date.parse(w.startsAt) <= now && now < Date.parse(w.endsAt);

type Tx = Prisma.TransactionClient;
export async function readRound(db: Tx, stream: Stream) {
  const row = await db.platformSetting.findUnique({ where: { key: scheduleKey(stream) } });
  return row ? { ...roundSchema.parse(JSON.parse(row.value)), version: row.updatedAt.toISOString() } : null;
}

export const scheduleChange = z
  .object({
    streams: z.array(z.enum(streams)).min(1).max(streams.length),
    versions: z.record(z.string(), z.string().nullable()),
    round: z.number().int().min(7).max(9999),
    start: z.string(),
    end: z.string(),
    confirmNext: z.boolean(),
  })
  .strict();

export async function setRounds(
  tx: Tx,
  actor: { id: string; superadmin: boolean },
  input: unknown,
  now = new Date(),
) {
  if (!actor.superadmin) throw new ScheduleError("Only a superadmin can edit rounds.");
  const parsed = scheduleChange.safeParse(input);
  if (!parsed.success) throw new ScheduleError("Enter a round number from 7 to 9999 and both dates.");
  const { streams: chosen, versions, round, start, end, confirmNext } = parsed.data;
  const startsAt = utcFromInput(start),
    endsAt = utcFromInput(end);
  if (startsAt >= endsAt) throw new ScheduleError("Closing must be after opening.");
  // The same lock serializes opening, first-time configuration and multi-stream edits.
  await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(hashtextextended('experience.round.v1',0))`;
  for (const stream of streams.filter((s) => chosen.includes(s))) {
    const key = scheduleKey(stream);
    const prior = await readRound(tx, stream);
    if ((prior?.version ?? null) !== versions[stream])
      throw new ScheduleError("Another administrator changed this schedule. Refresh before saving.");
    if (prior && round < prior.round) throw new ScheduleError("Earlier rounds cannot be reused.");
    if (prior && prior.round !== round && (!confirmNext || prior.enabled))
      throw new ScheduleError("Close public intake and confirm the new round first.");
    if (prior?.enabled && !within(prior, now.getTime()))
      throw new ScheduleError("Turn off the public schedule before changing an inactive window.");
    const record = roundSchema.parse({
      round,
      startsAt,
      endsAt,
      enabled: prior?.round === round && prior.enabled,
      ...(prior?.round === round && prior.testing && { testing: true }),
    });
    const value = JSON.stringify(record);
    const updatedAt = new Date(Math.max(now.getTime(), prior ? Date.parse(prior.version) + 1 : 0));
    await tx.platformSetting.upsert({
      where: { key },
      create: { key, value, updatedAt },
      update: { value, updatedAt },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "experience.round.schedule",
        targetType: "PlatformSetting",
        targetId: key,
        detail: JSON.stringify({ before: prior, after: record }),
      },
    });
  }
}
