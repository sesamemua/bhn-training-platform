import { z } from "zod";
import { equipDateError } from "./calendar-dates";
import { LIFT_ROLES } from "./lift-roles";
import { wordCount, type VentureLiftFormData } from "./types";

export const LIFT_WINDOW = "Round 8 · Pre-screening deadline";
export const LIFT_PATH = "/apply/venture-lift";
export const LIFT_INTENT = "I confirm that the information provided is accurate and that I fully understand the requirements of the EQUIP VentureLift program. I intend my printed name to be my electronic signature.";

const line = z.string().trim().max(500).regex(/^[^\r\n\x00]*$/);
const date = z.string().max(10);
const flag = z.boolean();
const ip = z.object({
  inventionDisclosureChecked: flag, inventionDisclosureDate: date,
  provisionalPatentChecked: flag, provisionalPatentDate: date,
  fullPatentChecked: flag, fullPatentDate: date,
  licensedTechnologyChecked: flag, licensedTechnologyDate: date,
}).partial().strict();

const currentRole = z.enum(LIFT_ROLES);
export const liftFields = z.object({
  companyName: line, companyWebsite: line, fullName: line, institutionAffiliation: line,
  departmentProgram: line, currentRole,
  institutionalEmail: line, applicantTitleInCompany: line, applicantTimeCommitment: line,
  piFullName: line, piInstitutionAffiliation: line, piDepartmentProgram: line,
  piInstitutionalEmail: line, piTitleInCompany: line, ip,
  companyOverview: z.string().max(10000), projectSummary: z.string().max(10000),
  eligibilityStemProfessional: flag, eligibilityCanadianIp: flag,
  eligibilityHealthOutcomesBiomanufacturing: flag, eligibilityAcceleratorParticipated: flag,
  acceleratorPrograms: line, eligibilityPreseedStageReady: flag, eligibilityNoDuplicateFunding: flag,
  eligibilityPiHoldsFunds: flag, signaturePrintedName: line, signatureDate: date,
}).partial().strict();

export const liftAccess = z.object({
  email: z.string().trim().email().max(200).toLowerCase(), name: line.min(2).max(160),
}).strict();

export function validateVentureLift(f: VentureLiftFormData): string[] {
  const errors: string[] = [];
  const dateError = equipDateError(f);
  if (dateError) errors.push(dateError);

  if (!f.companyName?.trim())   errors.push("Company: Company Name is required");

  // Applicant
  if (!f.fullName?.trim())                errors.push("Applicant: Full Name is required");
  if (!f.institutionAffiliation?.trim())  errors.push("Applicant: Institution / Affiliation is required");
  if (!f.departmentProgram?.trim())       errors.push("Applicant: Department / Program is required");
  if (!currentRole.safeParse(f.currentRole).success) errors.push("Applicant: Select a valid Current Role");
  if (!f.institutionalEmail?.trim())      errors.push("Applicant: Institutional Email is required");
  if (!f.applicantTitleInCompany?.trim()) errors.push("Applicant: Title / Position in the Company is required");
  if (!f.applicantTimeCommitment?.trim()) errors.push("Applicant: Estimated time commitment is required");

  // PI
  if (!f.piFullName?.trim())                errors.push("PI: Full Name is required");
  if (!f.piInstitutionAffiliation?.trim())  errors.push("PI: Institution / Affiliation is required");
  if (!f.piDepartmentProgram?.trim())       errors.push("PI: Department / Program is required");
  if (!f.piInstitutionalEmail?.trim())      errors.push("PI: Institutional Email is required");

  // Word-limited fields
  if (!f.companyOverview?.trim()) errors.push("Company Overview is required");
  if (wordCount(f.companyOverview) > 100) errors.push("Company Overview exceeds the 100-word limit");

  if (!f.projectSummary?.trim()) errors.push("Project Summary is required");
  if (wordCount(f.projectSummary) > 100) errors.push("Project Summary exceeds the 100-word limit");

  // Eligibility checklist — all seven must be checked
  if (!f.eligibilityStemProfessional)             errors.push("Eligibility: STEM professional + leadership role attestation required");
  if (!f.eligibilityCanadianIp)                   errors.push("Eligibility: Canadian IP attestation required");
  if (!f.eligibilityHealthOutcomesBiomanufacturing) errors.push("Eligibility: Human health + biomanufacturing attestation required");
  if (!f.eligibilityAcceleratorParticipated)      errors.push("Eligibility: Accelerator participation attestation required");
  if (f.eligibilityAcceleratorParticipated && !f.acceleratorPrograms?.trim()) {
    errors.push("Eligibility: List the accelerator / incubator programs");
  }
  if (!f.eligibilityPreseedStageReady)            errors.push("Eligibility: Pre-seed / seed stage readiness attestation required");
  if (!f.eligibilityNoDuplicateFunding)           errors.push("Eligibility: No-duplicate-funding attestation required");
  if (!f.eligibilityPiHoldsFunds)                 errors.push("Eligibility: PI agrees to hold funds attestation required");

  // Signature
  if (!f.signaturePrintedName?.trim()) errors.push("Signature: Printed Name is required");
  if (!f.signatureDate?.trim())        errors.push("Signature: Date is required");

  return errors;
}

export function validatePublicLift(f: VentureLiftFormData, consent: boolean, now: Date) {
  const errors = validateVentureLift(f);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const valid = (value?: string) => value && z.iso.date().safeParse(value).success && value <= today;
  if (!z.string().email().safeParse(f.piInstitutionalEmail).success) errors.push("Enter a valid PI institutional email.");
  for (const key of ["inventionDisclosure", "provisionalPatent", "fullPatent", "licensedTechnology"] as const) {
    if (f.ip?.[`${key}Checked`] && !valid(f.ip[`${key}Date`])) {
      errors.push("Enter a valid date, not in the future, for every selected IP milestone.");
      break;
    }
  }
  if (!consent) errors.push("Confirm the declaration and your intent to sign.");
  if (!valid(f.signatureDate)) errors.push("Enter a valid signature date, not in the future.");
  return errors;
}
