export const draftLifetime = 21 * 24 * 60 * 60 * 1000;

export const draftNotice =
  "No account needed. Unsubmitted drafts and their files expire 21 days after the first save, even while awaiting signatures. Edits and new links do not extend this deadline. Intake may close sooner.";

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
