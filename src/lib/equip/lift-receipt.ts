import { LIFT_INTENT } from "./lift-prescreen";
import { LIFT_LABELS } from "./lift-roles";
import type { VentureLiftFormData } from "./types";
import type { ReceiptSection } from "./venture-connect-receipt";

// Explicit allow-list: no private links, storage keys, review notes or staff fields.
export function liftReceiptSections(f: VentureLiftFormData, signedAt: Date): ReceiptSection[] {
  const row = (label: string, value?: string) => ({ label, value: value?.trim() || "Not provided" });
  const answer = (label: string, value?: boolean) => row(label, value ? "Yes" : "No");
  const milestone = (label: string, checked?: boolean, date?: string) =>
    row(label, checked ? "Yes: " + date : "Not selected");
  const ip = f.ip;
  return [
    { heading: "Company", rows: [
      row("Company name", f.companyName), row("Website", f.companyWebsite),
      row("Company overview", f.companyOverview), row("Project summary", f.projectSummary),
    ] },
    { heading: "Applicant information", rows: [
      row("Full name", f.fullName), row("Institution", f.institutionAffiliation),
      row("Department / program", f.departmentProgram),
      row("Current role", f.currentRole && LIFT_LABELS[f.currentRole]),
      row("Institutional email", f.institutionalEmail), row("Company position", f.applicantTitleInCompany),
      row("Time commitment", f.applicantTimeCommitment),
    ] },
    { heading: "Principal investigator", rows: [
      row("Full name", f.piFullName), row("Institution", f.piInstitutionAffiliation),
      row("Department / program", f.piDepartmentProgram), row("Institutional email", f.piInstitutionalEmail),
      row("Company position", f.piTitleInCompany),
    ] },
    { heading: "Intellectual property", rows: [
      milestone("Invention disclosure to home institution", ip?.inventionDisclosureChecked, ip?.inventionDisclosureDate),
      milestone("Provisional patent", ip?.provisionalPatentChecked, ip?.provisionalPatentDate),
      milestone("Full patent", ip?.fullPatentChecked, ip?.fullPatentDate),
      milestone("Licensed technology", ip?.licensedTechnologyChecked, ip?.licensedTechnologyDate),
    ] },
    { heading: "Eligibility confirmations", rows: [
      answer("STEM professional, eligible affiliation and leadership role", f.eligibilityStemProfessional),
      answer("Canadian innovation and IP requirements", f.eligibilityCanadianIp),
      answer("Human health impact and biomanufacturing", f.eligibilityHealthOutcomesBiomanufacturing),
      answer("Accelerator or incubator participation", f.eligibilityAcceleratorParticipated),
      row("Programs", f.acceleratorPrograms),
      answer("Pre-seed or seed stage readiness", f.eligibilityPreseedStageReady),
      answer("Commercialization activities without duplicate funding", f.eligibilityNoDuplicateFunding),
      answer("PI accepts responsibility for holding the funds", f.eligibilityPiHoldsFunds),
    ] },
    { heading: "Electronic signature", rows: [
      row("Declaration accepted", LIFT_INTENT), row("Printed name", f.signaturePrintedName),
      row("Signature date", f.signatureDate), row("Signed at (UTC)", signedAt.toISOString()),
    ] },
  ];
}
