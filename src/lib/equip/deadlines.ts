/**
 * Helpers for Equip funding-window deadlines.
 *
 * Server-only — depends on prisma + Date math that has no value
 * in the browser. Centralised here so the gating logic stays in
 * one place and the admin / applicant / submit-route call sites
 * stay one-liners.
 *
 * Time zone: the PDFs say deadlines are typically "12:00 PM EST"
 * (Eastern Standard Time, UTC-5 year-round per the PDFs — BHN
 * doesn't observe DST in their printed materials). We store the
 * absolute Date at the UTC moment that corresponds to noon
 * Toronto on the chosen calendar date. The conversion runs
 * client-side in the date+time picker on the admin page; this
 * module just treats `deadlineAt` as a UTC instant.
 */
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { STREAM_META, type EquipStream } from "@/lib/equip/types";
import { intakeCloseKey, isIntakeClosed, parseIntakeClose, type IntakeClose } from "@/lib/equip/intake-close";

/** A stream's intake-close row (see intake-close.ts), read once per request. */
export const intakeCloseFor = cache(async (stream: EquipStream): Promise<IntakeClose | null> => {
  const row = await prisma.platformSetting.findUnique({
    where: { key: intakeCloseKey(stream) },
    select: { value: true },
  });
  return parseIntakeClose(row?.value);
});

/** True once the stream's intake has been ended outright. */
export async function streamIntakeClosed(stream: EquipStream, now: Date = new Date()): Promise<boolean> {
  return isIntakeClosed(await intakeCloseFor(stream), now);
}

/**
 * What to tell somebody starting or submitting a new application after
 * the stream's intake was ended; null while it is still open.
 */
export async function intakeClosedMessage(stream: EquipStream, now: Date = new Date()): Promise<string | null> {
  const close = await intakeCloseFor(stream);
  if (!close || !isIntakeClosed(close, now)) return null;
  return `${STREAM_META[stream].name} applications closed on ${formatDeadlineEastern(close.closesAt)}. New applications can't be started or submitted. Questions: equip@biohubnet.ca.`;
}

export type DeadlineStatus = "open" | "closed" | "extended";

export interface DeadlineRow {
  id: string;
  stream: string;
  deadlineAt: Date;
  originalDeadlineAt: Date;
  status: string;
  cycleLabel: string | null;
  note: string | null;
  closedAt: Date | null;
  extendedAt: Date | null;
  createdAt: Date;
}

/** Is the given row effectively accepting submissions right now?
 *  Closed → never. Anything else → yes if deadlineAt is in the
 *  future (we let admins create future-dated windows so the
 *  applicant page can show "next deadline" copy without re-opening
 *  every cycle).
 *
 *  "scheduled" counts. VentureConnect runs monthly rounds that are
 *  published a year ahead, and a row only becomes "open" when an
 *  admin loads /admin/equip/deadlines and the sync re-stamps it. That
 *  made the rollover depend on somebody visiting a page: the day the
 *  September round closed, October was still "scheduled" and the next
 *  applicant was told there was no open window at all. The next
 *  published deadline that has not passed IS the current round. */
export function isOpenForSubmissions(row: Pick<DeadlineRow, "status" | "deadlineAt">, now: Date = new Date()): boolean {
  if (row.status === "closed") return false;
  return row.deadlineAt.getTime() >= now.getTime();
}

/** The statuses a window can carry and still be the one an application
 *  is judged against. Closed is the only word that stops it. */
export const SUBMITTABLE_STATUSES = ["open", "extended", "scheduled"] as const;

/**
 * The next deadline a new application for this stream would be
 * judged against. Picks the earliest deadlineAt among rows that
 * are still effectively-open. Returns null when no future window
 * exists — the /equip submit endpoint blocks new submissions
 * with a clear "no open cycle" error in that case. Also null once the
 * stream's intake has been ended outright, so a one-off window never
 * rolls into the next scheduled round (intake-close.ts).
 */
export const nextOpenDeadline = cache(async (stream: EquipStream): Promise<DeadlineRow | null> => {
  const now = new Date();
  if (await streamIntakeClosed(stream, now)) return null;
  const rows = await prisma.equipDeadline.findMany({
    where: {
      stream,
      status: { in: [...SUBMITTABLE_STATUSES] },
      deadlineAt: { gte: now },
    },
    orderBy: { deadlineAt: "asc" },
    take: 1,
  });
  return rows[0] ?? null;
});

/** Every stream's next open deadline in one fetch. Useful for the
 *  /equip landing page. */
export const nextOpenDeadlines = cache(async (): Promise<Record<EquipStream, DeadlineRow | null>> => {
  const now = new Date();
  const rows = await prisma.equipDeadline.findMany({
    where: {
      status: { in: [...SUBMITTABLE_STATUSES] },
      deadlineAt: { gte: now },
    },
    orderBy: { deadlineAt: "asc" },
  });
  const byStream: Record<string, DeadlineRow | null> = {
    venture_connect:       null,
    venture_lift:          null,
    innovation_fellowship: null,
  };
  for (const row of rows) {
    if (byStream[row.stream] == null) byStream[row.stream] = row;
  }
  for (const stream of Object.keys(byStream) as EquipStream[]) {
    if (byStream[stream] && (await streamIntakeClosed(stream, now))) byStream[stream] = null;
  }
  return byStream as Record<EquipStream, DeadlineRow | null>;
});

/** All deadlines for the admin list / calendar view. Newest
 *  first; both open and closed surfaced (filter client-side). */
export async function listDeadlines(): Promise<DeadlineRow[]> {
  return prisma.equipDeadline.findMany({
    orderBy: { deadlineAt: "desc" },
  });
}

/**
 * Format a UTC Date as a noon-Eastern wall-clock for display.
 * We always emit Toronto wall-clock for human readability — the
 * raw UTC time is irrelevant to applicants who read "May 1 at
 * 12:00 PM ET" not "May 1 at 17:00 UTC".
 */
export function formatDeadlineEastern(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("en-US", {
    timeZone: "America/Toronto",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  });
}

/** True iff the date is already in the past. Useful for the
 *  admin list view to render closed-by-time rows differently
 *  from manually-closed ones. */
export function isPastDeadline(d: Date | string): boolean {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.getTime() < Date.now();
}
