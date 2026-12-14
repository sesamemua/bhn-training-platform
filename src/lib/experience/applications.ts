import { INSTITUTIONS } from "@/lib/equip/institutions";

export const streams = ["short-term", "long-term", "mobility"] as const;
export type Stream = (typeof streams)[number];
export const isStream = (s: string): s is Stream => streams.some((value) => value === s);
export const titles: Record<Stream, string> = {
  "short-term": "Short-term Knowledge Exchange",
  "long-term": "Long-term Knowledge Exchange",
  mobility: "Mobility Award",
};
export const pathFor = (stream: Stream) => "/apply/experience/" + stream;
export const adminPath = "/admin/workspace/knowledge-exchange/applications";
const base = "https://biohubnet.ca/download/";
export const originals = {
  "short-term": base + "experience-short-term-knowledge-exchange-v7.0-corrected-20261204.pdf",
  "long-term": base + "experience-long-term-knowledge-exchange-v7.0.pdf",
  mobility: base + "experience-mobility-award-v7.0.pdf",
  attestation: base + "knowledge-exchange-attestation.pdf",
};

export type Answers = Record<string, string>;
export type FileInfo = { slot: string; name: string };
type Kind = "text" | "email" | "date" | "money" | "number" | "url" | "tel" | "textarea" | "check";
export type Question = {
  id: string;
  label: string;
  type: Kind | "select";
  options?: string[];
  optional?: boolean;
  words?: number;
  hint?: string;
};
export type Section = { title: string; fields: Question[] };
export type DocumentSlot = { slot: string; label: string; hint: string; source?: string };
const field = (
  id: string,
  label: string,
  type: Kind = "text",
  optional = false,
  hint?: string,
): Question => ({ id, label, type, optional, hint });
const select = (id: string, label: string, options: string[]): Question => ({
  id,
  label,
  type: "select",
  options,
});
const essay = (id: string, label: string, words: number, hint?: string): Question => ({
  id,
  label,
  type: "textarea",
  words,
  hint,
});
const yesNo = ["Yes", "No"];
export const positions = [
  "Master's student",
  "PhD student",
  "Postdoctoral fellow",
  "Research associate",
  "Lab technician",
];
const travelTypes = {
  Airfare: "Airfare",
  Rail: "Rail",
  Rideshare: "Rideshare",
  Taxi: "Taxi",
  VehicleRental: "Vehicle rental",
  Mileage: "Mileage",
};
export const wordsIn = (text: string) => text.trim().split(/\s+/u).filter(Boolean).length;
export const formatCAD = (value: number) =>
  value.toLocaleString("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
export const includesMobility = (s: Stream, a: Answers) => s !== "long-term" || a.mobility === "Yes";
export const internationalHold = (s: Stream, a: Answers) =>
  s !== "mobility" && a.destination === "International" && (s === "short-term" || a.securityRisk !== "No");
export const holdText =
  "Submission is on hold. The completed attestation is Protected B. Do not upload or email it or any research-security documents. Wait for a confirmed secure channel from BioHubNet.";

export function amounts(s: Stream, a: Answers) {
  const index = positions.indexOf(a.position);
  const level = index < 2 ? 0 : index === 2 ? 1 : 2;
  const stipend =
    s !== "long-term" || index < 0
      ? 0
      : a.months === "4"
        ? [10000, 16700, 20000][level]
        : a.months === "6"
          ? [15000, 25000, 30000][level]
          : 0;
  const cash = (key: string) => Math.round((Number(a[key]) || 0) * 100);
  const travel =
    includesMobility(s, a) && a.travel === "Yes"
      ? Object.keys(travelTypes).reduce((sum, key) => sum + cash(key), 0) / 100
      : 0;
  const housing = includesMobility(s, a) && a.housing === "Yes" ? cash("housingAmount") / 100 : 0;
  return {
    stipend,
    travel,
    housing,
    total: (stipend * 100 + Math.round(travel * 100) + housing * 100) / 100,
  };
}

export function sections(s: Stream, a: Answers, expansion: boolean): Section[] {
  const ke = s !== "mobility",
    short = s === "short-term",
    long = s === "long-term";
  const international = a.destination === "International";
  const groups: Section[] = [];
  const add = (title: string, ...fields: Question[]) => groups.push({ title, fields });
  add(
    "Applicant",
    field("name", "Full name"),
    field("email", "Email", "email"),
    ...(ke ? [field("phone", "Phone number", "tel"), select("position", "Current position", positions)] : []),
  );
  if (ke) {
    add(
      "Home institution",
      select(
        "home",
        "Academic institution",
        INSTITUTIONS.filter((i) => i.tier === "current" || (short && expansion))
          .map((i) => i.name)
          .sort(),
      ),
      field(
        "enrolled",
        long ? "I will be enrolled here for the full placement." : "I am currently enrolled here.",
        "check",
      ),
      field("homePI", "Home supervisor(s)"),
      field("homeEmail", "Home supervisor email", "email"),
      field("homeFaculty", "Faculty, department or program"),
    );
    add(
      "Host institution",
      field("host", "Host institution"),
      field("hostPI", "Host supervisor"),
      field("hostEmail", "Host supervisor email", "email"),
      field("hostFaculty", "Faculty, department or program"),
      field("different", "My home and host institutions are different.", "check"),
    );
  }
  add(
    "Placement",
    ...(ke
      ? [select("destination", "Placement type", ["Within Canada", "International"])]
      : [
          field(
            "internship",
            "This request is for an EXPERIENCE industry internship. Knowledge Exchange mobility is included in the exchange application.",
            "check",
          ),
        ]),
    ...(long
      ? [select("months", "Duration in months", ["4", "6"])]
      : short
        ? []
        : [field("months", "Placement duration in months", "number")]),
    field("start", "Start date", "date"),
    field("end", "End date", "date"),
    ...(long ? [select("mobility", "Include a Mobility Award application?", yesNo)] : []),
  );
  if (ke) {
    add(
      "Project",
      field("title", "Project title"),
      select("projectType", "Project type", ["Cross-disciplinary collaboration", "New skills development"]),
      ...(short
        ? [essay("summary", "Project summary", 50)]
        : [
            field("keywords", "Project keywords (up to five, separated by commas)"),
            essay("lay", "Lay summary", 200),
            essay("summary", "Summary for public release", 50),
          ]),
    );
    add(
      "Training proposal",
      essay(
        "gap",
        "Research background and training gap",
        short ? 150 : 300,
        short
          ? undefined
          : "Compare both labs’ strengths, the skills gap and how the exchange fills it. For travel abroad, explain why the training is not readily available in Canada.",
      ),
      essay(
        "training",
        short
          ? "Training activities and anticipated impact on your research"
          : "Training goals and proposed activities",
        300,
        short
          ? undefined
          : "Include objectives, timeline before, during and after, who will train you and time at the host site.",
      ),
      ...(long
        ? [
            essay(
              "impact",
              "Impact on your research",
              300,
              "Include techniques, expected results, skills validation and how you will transfer knowledge back to your home lab in Canada.",
            ),
          ]
        : []),
      essay(
        "advancement",
        "Advancement in biomanufacturing",
        300,
        "Explain the link to biomanufacturing and the expected impact in Canada.",
      ),
      ...(long
        ? [
            essay(
              "career",
              "Personal statement and career development",
              300,
              "Describe your goals, relevant experience and how the placement advances your career.",
            ),
          ]
        : []),
    );
    if (international && short)
      add(
        "International placement",
        essay("justification", "Why is this training not readily available in Canada?", 150),
        essay(
          "transfer",
          "How will you transfer the knowledge and skills back to your home institution or group?",
          150,
        ),
      );
    if (international && long)
      add(
        "International placement",
        field("return", "I will return to Canada following the placement.", "check"),
        field(
          "permission",
          "I am legally permitted to undertake this placement and will obtain and maintain all visas, permits and institutional approvals.",
          "check",
        ),
        field(
          "assessment",
          "I reviewed the Government of Canada National Security Guidelines and completed a self-assessment. If applicable, I will provide the research security risk assessment and mitigation plan through an approved secure channel.",
          "check",
        ),
        field(
          "compliance",
          "I will follow all applicable institutional and national research security policies and guidelines.",
          "check",
        ),
        select(
          "securityRisk",
          "Does your project involve a potential research security risk or require an attestation?",
          ["Yes", "No", "Unsure"],
        ),
      );
    if (long) {
      for (const n of [1, 2, 3])
        add(
          "Arm’s-length reviewer " + n,
          field("reviewer" + n, "Name"),
          field("department" + n, "Department or faculty"),
          field("institution" + n, "Institution"),
          field("reviewEmail" + n, "Email", "email"),
        );
      add(
        "Reviewer independence",
        field("independent", "None of these reviewers directly supervises or collaborates with me.", "check"),
      );
    }
  }
  if (includesMobility(s, a)) {
    if (!short)
      add(
        "Training site",
        field("address", "Home address"),
        field("site", "Training organization"),
        field("siteAddress", "Training site address"),
        field("housingAddress", "Accommodation address, if known", "text", true),
      );
    add(
      short ? "Placement expenses" : "Mobility request",
      field(
        "relocation",
        "I am relocating or travelling more than two hours each way to the training site.",
        "check",
      ),
      select("housing", "Request accommodation funding?", yesNo),
      select("travel", "Request travel funding?", yesNo),
    );
    if (a.housing === "Yes") {
      add(
        "Proposed accommodation",
        field("listing", "Listing URL", "url", a.kind === "Family or friend"),
        field(
          "estimate",
          short ? "Estimated cost (CAD, rounded up)" : "Estimated monthly cost (CAD, rounded up)",
          "number",
        ),
        select(
          "kind",
          "Accommodation type",
          short
            ? ["Airbnb", "Hotel", "Family or friend", "Sublease", "Other"]
            : ["Studio or one-bedroom apartment", "Other"],
        ),
        ...(a.kind === "Other" ? [field("otherKind", "Describe the accommodation")] : []),
        field(
          "housingAmount",
          "Accommodation requested (CAD, rounded up)",
          "number",
          false,
          short
            ? "Up to $2,000 for 31 nights."
            : "Up to $2,000/month for up to six months. Pre-approval required.",
        ),
      );
      if (short)
        add(
          "Stay details",
          field("checkIn", "Check-in", "date"),
          field("checkOut", "Check-out", "date"),
          field("lodging", "Accommodation address"),
          ...(a.kind === "Family or friend" ? [field("relationship", "Relationship to host")] : []),
        );
      else
        add(
          "Rental and cost sharing",
          select("lease", "Rental arrangement", ["Direct lease or rental", "Sublease", "Other"]),
          ...(a.lease === "Other" ? [field("leaseDetails", "Describe your arrangement")] : []),
          select("shared", "Will anyone else live here?", yesNo),
          ...(a.shared === "Yes"
            ? [
                field("occupants", "Number of additional occupants", "number"),
                field("relationship", "Relationship to you"),
                field("rentTotal", "Total accommodation cost (CAD)", "money"),
                field("contribution", "Your contribution (CAD)", "money"),
              ]
            : []),
          field("sharing", "Explain how you will share costs or why you will pay the full cost.", "textarea"),
        );
    }
    if (a.travel === "Yes")
      add(
        "Travel to and from the placement",
        ...(!short ? [select("trips", "Relocation trips", ["1", "2"])] : []),
        ...Object.entries(travelTypes).map(([key, label]) => field(key, label + " (CAD)", "money", true)),
      );
  }
  add(
    "Certification",
    ...(long
      ? [
          field(
            "consent",
            "I agree to the EXPERIENCE terms and conditions and will supply the information required by the funder.",
            "check",
          ),
        ]
      : []),
    ...(includesMobility(s, a)
      ? [
          field(
            "receipts",
            "My expenses and personal share are accurate. I will provide receipts and supporting documents for travel and housing.",
            "check",
          ),
        ]
      : []),
    field(
      "signed",
      "The information is accurate and the attached official signature pages are signed, printed and dated by all required signers.",
      "check",
    ),
  );
  return groups;
}

export function documents(s: Stream, a: Answers): DocumentSlot[] {
  const slots: DocumentSlot[] = [];
  if (s !== "mobility") {
    slots.push(
      {
        slot: "homeLetter",
        label: "Home supervisor support letter",
        hint: "Explain the skills gained and any existing collaboration.",
      },
      {
        slot: "hostLetter",
        label: "Host supervisor invitation",
        hint: "Include supervision, equipment and available resources.",
      },
      {
        slot: "signatures",
        label: "Signed placement page",
        hint:
          "Applicant, home and host supervisors. Print names and date each signature on page " +
          (s === "short-term" ? "4." : "6."),
        source: originals[s],
      },
    );
    if (s === "long-term")
      slots.push({
        slot: "cv",
        label: "Current CV",
        hint: "Technical training and relevant skills, two pages maximum.",
      });
  }
  if (s === "short-term" && a.housing === "Yes")
    slots.push({
      slot: "proof",
      label: "Accommodation evidence",
      hint:
        a.kind === "Family or friend"
          ? "Request for the family or friend allowance."
          : a.kind === "Sublease"
            ? "Sublease agreement."
            : "Booking, reservation, quote or equivalent evidence.",
    });
  if (s === "mobility" || (s === "long-term" && a.mobility === "Yes"))
    slots.push({
      slot: "mobilitySignature",
      label: "Signed Mobility Award page",
      hint: "Applicant signature, printed name and date on page 2.",
      source: originals.mobility,
    });
  return slots;
}
