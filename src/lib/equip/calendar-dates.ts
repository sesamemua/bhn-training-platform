import { z } from "zod";

// Check only calendar controls. In particular, eventDates is a free-text range.
// Blank fields remain valid for drafts; required fields depend on the stream.
const date = z.iso.date().or(z.literal("")).nullish();
const calendarDates = z.object({
  ip: z.object({
    inventionDisclosureDate: date,
    provisionalPatentDate: date,
    fullPatentDate: date,
    licensedTechnologyDate: date,
  }).nullish(),
  signatureDate: date,
  companyIncorporationDate: date,
  primarySignatureDate: date,
  founderSignatureDate: date,
  piSignatureDate: date,
  planTimeline: z.array(z.object({ completionDate: date })).nullish(),
  graduationDate: date,
  internshipStartDate: date,
  internshipEndDate: date,
  applicantSignatureDate: date,
  supervisorSignatureDate: date,
  previousFunding: z.array(z.object({ date })).nullish(),
  fellowshipMilestones: z.array(z.object({ targetDate: date })).nullish(),
});

export function equipDateError(fields: unknown): string | null {
  return calendarDates.safeParse(fields).success
    ? null
    : "Enter a valid calendar date with a four-digit year (YYYY-MM-DD).";
}
