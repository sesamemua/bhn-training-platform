import { amounts, type Answers, type Stream } from "./applications";

export const queueStages = {
  submitted: "Submitted",
  under_review: "Under review",
  reviewed: "Reviewed",
} as const;
export type Stage = keyof typeof queueStages;
export const pageSize = 25;
export type Filters = { stream: Stream | ""; stage: Stage | ""; search: string; page: number };
export const initialFilters: Filters = { stream: "", stage: "", search: "", page: 0 };

export function queueRow(
  id: string,
  stream: Stream,
  cycle: string,
  stage: Stage,
  submittedAt: Date,
  a: Answers,
  mine: boolean,
  test = false,
) {
  return {
    id,
    stream,
    cycle,
    stage,
    submittedAt: submittedAt.toISOString(),
    name: a.name,
    institution: a.home || a.site,
    requested: amounts(stream, a).total,
    mine,
    test,
  };
}
export type QueueRow = ReturnType<typeof queueRow>;
export type QueuePage = { rows: QueueRow[]; total: number };
export type Pipeline = {
  stream: Stream;
  open: boolean;
  cycle: string;
  counts: Record<Stage | "draft" | "signing", number>;
};
export const emptyCounts = () => ({ draft: 0, signing: 0, submitted: 0, under_review: 0, reviewed: 0 });

export function reviewAccess(
  item: { status: string; userId: string; reviewedBy: string | null; answers: unknown },
  user: { id: string; email: string },
) {
  const a = item.answers as Answers;
  if (
    item.userId === user.id ||
    [a.email, a.homeEmail, a.hostEmail].some(
      (e) => e && e.trim().toLowerCase() === user.email.trim().toLowerCase(),
    )
  )
    return "conflict";
  if (item.status === "submitted" && !item.reviewedBy) return "available";
  if (item.status === "under_review" && item.reviewedBy === user.id) return "mine";
  return "unavailable";
}

// Numbered notes live beside the assessment in reviewNote, so the schema stays unchanged.
// Plain text from before review notes reads as an assessment with no notes.
export type ReviewNote = { field: string; text: string };
// test: staff marked it as a test application (R, 2026-12-18: real applications, staff decide what is a test).
export type Review = { assessment: string; notes: ReviewNote[]; test?: boolean };
export function parseReview(raw: string | null | undefined): Review {
  try {
    const value = JSON.parse(raw ?? "");
    if (value?.v === 1)
      return {
        assessment: String(value.assessment ?? ""),
        notes: (Array.isArray(value.notes) ? value.notes : []).filter(
          (n: ReviewNote) => typeof n?.field === "string" && typeof n?.text === "string",
        ),
        ...(value.test === true && { test: true }),
      };
  } catch {}
  return { assessment: raw ?? "", notes: [] };
}
export const encodeReview = ({ assessment, notes, test }: Review) =>
  JSON.stringify({ v: 1, assessment, notes, ...(test && { test: true }) });
