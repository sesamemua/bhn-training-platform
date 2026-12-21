export const draftLifetime = 21 * 24 * 60 * 60 * 1000;
export const shortDraftLifetime = 28 * 24 * 60 * 60 * 1000;

export const draftNotice =
  "No account needed. Unsubmitted drafts and their files expire 21 days after the first save, even while awaiting signatures. Edits and new links do not extend this deadline. Intake may close sooner.";

export function draftInstructions(stream: string, expires?: string) {
  if (stream !== "short-term") return expires ? draftDeadline(expires) : draftNotice;
  const rule = "Each successful draft save gives you another 28 days (4 weeks). Opening a link does not extend this time or the application round.";
  return expires ? draftDeadline(expires) + " " + rule :
    "No account needed. Unsubmitted drafts and files expire 28 days after the latest save, even while awaiting signatures. The application round may close sooner.";
}

export function draftDeadline(iso: string) {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Toronto",
    dateStyle: "long",
    timeStyle: "long",
  }).format(new Date(iso));
  return "Submit before " + date + ". Unsubmitted drafts and files are deleted after this time. Intake may close sooner.";
}

export function draftExpired(row: { draftExpiresAt: Date | null; submittedAt: Date | null }, now = Date.now()) {
  return !row.submittedAt && !!row.draftExpiresAt && row.draftExpiresAt.getTime() <= now;
}
