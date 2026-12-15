import type { Prisma } from "@prisma/client";
import { roundFor } from "./rounds";
import { STREAM_META, type EquipStream } from "./types";
import { absolute } from "@/lib/notify/email";
import { LIFT_PATH } from "./lift-prescreen";

type Window = { stream: string; cycleLabel: string | null; deadlineAt: Date };

export function reviewScope(windows: Window[], filters: { stream?: string; round?: string }) {
  const stream = filters.stream && Object.hasOwn(STREAM_META, filters.stream) ? filters.stream as EquipStream : "";
  const ordered = windows.filter(w => w.stream === "venture_lift").sort((a, b) => +a.deadlineAt - +b.deadlineAt);
  const rounds = ordered.map(w => roundFor(w.stream, w.deadlineAt, ordered)?.number);
  const choices = Array.from(new Set(rounds.filter((n): n is number => !!n))).reverse();
  const round = (!stream || stream === "venture_lift") && filters.round && /^\d{1,3}$/.test(filters.round) ? Number(filters.round) : null;
  const scope: Prisma.EquipApplicationWhereInput = stream ? { stream } : {};
  if (round) {
    // Accountless forms are stamped on creation, including drafts. Existing
    // account-based applications still use their original deadline windows.
    scope.stream = "venture_lift";
    scope.OR = [
      { userId: null, formData: { path: ["_lift", "round"], equals: round } },
      ...ordered.flatMap((w, i) => rounds[i] === round ? [{
        userId: { not: null }, submittedAt: { lte: w.deadlineAt, ...(i && { gt: ordered[i - 1].deadlineAt }) },
      }] : []),
    ];
  }
  return { scope, stream, round, choices };
}

export function isPublicLift(app: { userId: string | null; stream: string; applicationStage: string }) {
  return app.userId === null && app.stream === "venture_lift" && app.applicationStage === "pre_screen";
}

export function liftNextStep(status: string) {
  switch (status) {
    case "under_review": return "Your pre-screening is under review. No action is needed now.";
    case "info_requested": return "Please update and resubmit your pre-screening before the deadline. Request a new private link with the same institutional email at " + absolute(LIFT_PATH);
    case "pre_screen_approved": return "Your pre-screening has passed. Our team will contact you separately about the next steps. Full applications are by invitation only. This is not a funding decision.";
    case "pre_screen_rejected": return "Your pre-screening was not selected to advance in this round.";
    default: return null;
  }
}

export function liftReviewEmail(app: { status: string; applicantName: string | null; reviewerNote: string | null; preScreenReviewerNote: string | null }) {
  const message = liftNextStep(app.status);
  if (!message) return null;
  const note = app.status === "info_requested" ? app.reviewerNote : app.status.startsWith("pre_screen_") ? app.preScreenReviewerNote : null;
  const text = [message, note, "BioHubNet EQUIP"].filter(Boolean).join("\n\n");
  return {
    subject: "VentureLift Round 8 | Pre-screening update | " + app.applicantName,
    text, html: "<p>" + text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\n", "<br>") + "</p>",
  };
}
