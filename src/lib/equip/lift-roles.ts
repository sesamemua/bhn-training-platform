// VentureLift pre-screening only. The wizard stores separate graduate roles;
// the pre-screening form has always stored a single graduate category.
export const LIFT_ROLES = [
  "grad_student", "postdoc", "scientific_associate", "research_associate", "innovation_commercialization_fellow",
] as const;
export type LiftRole = typeof LIFT_ROLES[number];
export const LIFT_LABELS: Record<LiftRole, string> = {
  grad_student: "Graduate Student (Master's or PhD)",
  postdoc: "Postdoctoral Fellow",
  scientific_associate: "Scientific Associate",
  research_associate: "Research Associate",
  innovation_commercialization_fellow: "Innovation/Commercialization Fellow",
};

export const LIFT_SPECIAL_REVIEW = "innovation_commercialization_fellow";
export const LIFT_REVIEW_NOTICE = "Case-by-case staff review";
export const LIFT_STANDARD_ROLES = "Master's and PhD students, postdoctoral fellows, scientific associates and research associates";
export const LIFT_FELLOW_NOTICE = "Innovation/Commercialization fellows may also apply. Staff review their eligibility case by case.";

export function liftOnlyRole(value: unknown): value is "scientific_associate" | typeof LIFT_SPECIAL_REVIEW {
  return value === "scientific_associate" || value === LIFT_SPECIAL_REVIEW;
}

export function liftRole(value: unknown): LiftRole | undefined {
  if (value === "master_student" || value === "phd_student" || value === "grad") return "grad_student";
  return LIFT_ROLES.find(role => role === value);
}

export function liftReviewLabel(value: unknown) {
  const role = liftRole(value);
  if (!role) return null;
  return role === LIFT_SPECIAL_REVIEW ? LIFT_LABELS[role] + " (" + LIFT_REVIEW_NOTICE + ")" : LIFT_LABELS[role];
}
