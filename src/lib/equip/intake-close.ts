/**
 * Ending a stream's intake outright, at one instant.
 *
 * VentureConnect runs monthly rounds published a year ahead, and the
 * next round that has not passed is always the current one
 * (`nextOpenDeadline` in deadlines.ts). That is right for a standing
 * programme and wrong for a one-off window: the moment the window
 * closed, intake would carry on into the next scheduled round without
 * anyone deciding it should.
 *
 * So a stream can carry one PlatformSetting row, `equip.intakeClose.<stream>`,
 * holding JSON `{ "closesAt": "<ISO instant>", "note": "…" }`. From that
 * instant on, no new application for the stream starts or submits,
 * whatever later rows the schedule holds. Submitted applications, the
 * schedule rows themselves and the other streams are untouched. Deleting
 * the row puts everything back exactly as it was.
 *
 * Pure module: no Prisma, no React. deadlines.ts reads the row.
 */
import type { EquipStream } from "@/lib/equip/types";

/** The PlatformSetting row for one stream. */
export const intakeCloseKey = (stream: EquipStream): string => `equip.intakeClose.${stream}`;

export interface IntakeClose {
  closesAt: Date;
  note: string | null;
}

/**
 * The stored row, read defensively. A row that is missing or cannot be
 * read closes nothing, the same rule as the Training Week registration
 * switch: a hand-edited row is not a reason to turn applicants away.
 */
export function parseIntakeClose(value: string | null | undefined): IntakeClose | null {
  if (!value) return null;
  try {
    const raw = JSON.parse(value) as Record<string, unknown>;
    if (typeof raw.closesAt !== "string") return null;
    const closesAt = new Date(raw.closesAt);
    if (Number.isNaN(closesAt.getTime())) return null;
    return { closesAt, note: typeof raw.note === "string" ? raw.note : null };
  } catch {
    return null;
  }
}

/**
 * Closed from the instant itself onward: one millisecond before it is
 * still open, the instant and everything after are closed. (A deadline
 * row's own check, `deadlineAt >= now`, still counts the exact instant
 * as open; this one does not.)
 */
export function isIntakeClosed(close: IntakeClose | null, now: Date = new Date()): boolean {
  return close !== null && now.getTime() >= close.closesAt.getTime();
}
