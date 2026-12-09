/**
 * Luma, the portal's own registration and Fourwaves, compared.
 *
 * Read on 9 December 2026 from each vendor's own pricing page, help centre
 * and changelog (numbered in SOURCES). The portal column comes from this
 * repo's own code. "unclear" means the vendor's pages did not settle it:
 * say so rather than guess. When a vendor changes its pricing, change the
 * numbers here and in FEE_PLANS, and bump READ_ON.
 */

export type AppKey = "luma" | "portal" | "fourwaves";
export type Support = "yes" | "partial" | "paid" | "no" | "unclear";
export interface Cell { s: Support; note: string; src?: number[] }
export type Row = { label: string } & Record<AppKey, Cell>;

export const APP_COLUMNS: { key: AppKey; name: string; role: string }[] = [
  { key: "luma", name: "Luma", role: "What the Symposium registers through today" },
  { key: "portal", name: "BHN Portal", role: "Our own registration, on our own server" },
  { key: "fourwaves", name: "Fourwaves", role: "Academic-conference platform from Québec" },
];

const S = {
  fwPricing: 1, fwReg: 2, fwAbstracts: 3, fwReview: 4, fwProgram: 5, fwPosters: 6, fwGateways: 7,
  fwChangelog: 8, fwSubprocessors: 9, fwStories: 10, fwWaitlist: 11, fwCoupons: 12, fwTax: 13,
  fwRefunds: 14, fwEmail: 15, fwBadges: 16, fwCerts: 17, fwCheckin: 18, fwLanguages: 19,
  fwUnregistered: 20, fwTimes: 21, fwPosterTags: 22, fwVotes: 23, fwAssistant: 24, fwConditional: 25,
  luPricing: 26, luPlus: 27, luNonprofit: 28, luQuestions: 29, luTickets: 30, luCoupons: 31,
  luWaitlist: 32, luPaid: 33, luTaxes: 34, luInvoices: 35, luCheckin: 36, luBadges: 37, luBlasts: 38,
  luExport: 39, luApi: 40, luMultiSession: 41, luZoom: 42, luPrivacy: 43, luVsWhova: 44,
  luVsBizzabo: 45, luRefunds: 46, stripe: 47,
  ptPilot: 48, ptForm: 49, ptCheckin: 50, ptPrint: 51, ptSpeakers: 52, ptAv: 53,
  fwCsee: 54,
} as const;

export const SOURCES: { n: number; label: string; url: string }[] = [
  { n: 1, label: "Fourwaves · Pricing", url: "https://fourwaves.com/pricing/" },
  { n: 2, label: "Fourwaves · Event registration", url: "https://fourwaves.com/event-registration/" },
  { n: 3, label: "Fourwaves · Abstract management", url: "https://fourwaves.com/abstract-management-software/" },
  { n: 4, label: "Fourwaves · Peer review", url: "https://fourwaves.com/peer-review-software/" },
  { n: 5, label: "Fourwaves · Conference program", url: "https://fourwaves.com/conference-program/" },
  { n: 6, label: "Fourwaves · Virtual poster sessions", url: "https://fourwaves.com/virtual-poster-sessions/" },
  { n: 7, label: "Fourwaves · University payment gateways", url: "https://fourwaves.com/university-payment-gateways/" },
  { n: 8, label: "Fourwaves · Changelog", url: "https://fourwaves.com/changelog/" },
  { n: 9, label: "Fourwaves · Subprocessors (data hosting)", url: "https://fourwaves.com/list-of-subprocessors/" },
  { n: 10, label: "Fourwaves · Customer stories", url: "https://fourwaves.com/customer-stories/" },
  { n: 11, label: "Fourwaves help · Waiting list", url: "https://help.fourwaves.com/en/articles/8759690-manage-the-registration-waiting-list" },
  { n: 12, label: "Fourwaves help · Coupon codes", url: "https://help.fourwaves.com/en/articles/8350140-create-edit-and-delete-coupon-codes" },
  { n: 13, label: "Fourwaves help · Tax rules", url: "https://help.fourwaves.com/en/articles/8758402-specify-tax-rules-to-costs-in-your-forms" },
  { n: 14, label: "Fourwaves help · Refunds", url: "https://help.fourwaves.com/en/articles/14756726-refunds-full-partial-service-fee-and-undoing-a-refund" },
  { n: 15, label: "Fourwaves help · Mass emails", url: "https://help.fourwaves.com/en/articles/8760915-send-mass-emails" },
  { n: 16, label: "Fourwaves help · Name badges", url: "https://help.fourwaves.com/en/articles/9375556-generate-name-badges" },
  { n: 17, label: "Fourwaves help · Certificates", url: "https://help.fourwaves.com/en/articles/12952874-generate-certificates" },
  { n: 18, label: "Fourwaves help · Check-in app", url: "https://help.fourwaves.com/en/articles/18300411-check-in-participants-with-the-mobile-app" },
  { n: 19, label: "Fourwaves help · Multilingual events", url: "https://help.fourwaves.com/en/articles/8755718-manage-a-multilingual-event" },
  { n: 20, label: "Fourwaves help · Unregistered presenter flag", url: "https://help.fourwaves.com/en/articles/10886390-unregistered-presenter-flag-in-the-submission-table" },
  { n: 21, label: "Fourwaves help · Sharing presentation times", url: "https://help.fourwaves.com/en/articles/13288690-sharing-presentation-times-with-presenters" },
  { n: 22, label: "Fourwaves help · Poster tags", url: "https://help.fourwaves.com/en/articles/18684870-generate-poster-tags" },
  { n: 23, label: "Fourwaves help · Voting for presentations", url: "https://help.fourwaves.com/en/articles/18457097-let-participants-vote-for-presentations" },
  { n: 24, label: "Fourwaves help · Event assistant (pre-launch check)", url: "https://help.fourwaves.com/en/articles/11542098-event-assistant" },
  { n: 25, label: "Fourwaves help · Conditional form fields", url: "https://help.fourwaves.com/en/articles/8761236-add-conditional-form-fields" },
  { n: 26, label: "Luma · Pricing", url: "https://luma.com/pricing" },
  { n: 27, label: "Luma help · Luma Plus", url: "https://help.luma.com/p/luma-plus" },
  { n: 28, label: "Luma help · Non-profits", url: "https://help.luma.com/p/luma-for-non-profits" },
  { n: 29, label: "Luma help · Registration questions", url: "https://help.luma.com/p/collect-registration-questions" },
  { n: 30, label: "Luma help · Ticket types", url: "https://help.luma.com/p/setting-up-ticket-types" },
  { n: 31, label: "Luma help · Coupons", url: "https://help.luma.com/p/create-coupons-for-paid-events" },
  { n: 32, label: "Luma help · Waitlist", url: "https://help.luma.com/p/waitlist" },
  { n: 33, label: "Luma help · Paid events", url: "https://help.luma.com/p/creating-a-paid-event" },
  { n: 34, label: "Luma help · Taxes", url: "https://help.luma.com/p/taxes-and-vat" },
  { n: 35, label: "Luma help · Invoices and receipts", url: "https://help.luma.com/p/customize-invoices-receipts" },
  { n: 36, label: "Luma help · Check-in", url: "https://help.luma.com/p/check-in" },
  { n: 37, label: "Luma help · Badges", url: "https://help.luma.com/p/printing-event-badges" },
  { n: 38, label: "Luma help · Blasts", url: "https://help.luma.com/p/sending-or-scheduling-event-blasts" },
  { n: 39, label: "Luma help · Guest CSV", url: "https://help.luma.com/p/download-guest-csv" },
  { n: 40, label: "Luma help · API", url: "https://help.luma.com/p/luma-api" },
  { n: 41, label: "Luma help · Multi-session events", url: "https://help.luma.com/p/multi-session-recurring-events" },
  { n: 42, label: "Luma help · Zoom", url: "https://help.luma.com/p/zoom-integration" },
  { n: 43, label: "Luma help · GDPR and security (data hosting)", url: "https://help.luma.com/p/gdpr-security" },
  { n: 44, label: "Luma help · Luma vs Whova", url: "https://help.luma.com/p/luma-vs-whova" },
  { n: 45, label: "Luma help · Luma vs Bizzabo", url: "https://help.luma.com/p/luma-vs-bizzabo" },
  { n: 46, label: "Luma help · Refunds", url: "https://help.luma.com/p/refunding-a-guest" },
  { n: 47, label: "Stripe · Canadian pricing", url: "https://stripe.com/en-ca/payments/pricing" },
  { n: 48, label: "BHN Portal · Registration pilot", url: "/admin/workspace/symposium-2026/registration-pilot" },
  { n: 49, label: "BHN Portal · Training Week registration form", url: "/admin/workspace/symposium-2026/registration" },
  { n: 50, label: "BHN Portal · Training Week check-in", url: "/admin/workspace/training-admin/check-in" },
  { n: 51, label: "BHN Portal · Print jobs", url: "/admin/workspace/symposium-2026/print" },
  { n: 52, label: "BHN Portal · Headshots & Bios", url: "/admin/workspace/symposium-2026/speakers" },
  { n: 53, label: "BHN Portal · AV (Livecast)", url: "/admin/workspace/symposium-2026/av" },
  { n: 54, label: "Fourwaves · CSEE 2026 at U of T", url: "https://event.fourwaves.com/csee2026/pages" },
];

const y = (note: string, ...src: number[]): Cell => ({ s: "yes", note, src });
const p = (note: string, ...src: number[]): Cell => ({ s: "partial", note, src });
const paid = (note: string, ...src: number[]): Cell => ({ s: "paid", note, src });
const n = (note: string, ...src: number[]): Cell => ({ s: "no", note, src });
const u = (note: string, ...src: number[]): Cell => ({ s: "unclear", note, src });

export const GROUPS: { title: string; rows: Row[] }[] = [
  {
    title: "Registration",
    rows: [
      {
        label: "Event page",
        luma: y("Hosted page and team calendar; embeddable button.", S.luPricing),
        portal: y("Our own landing page per event, with a calendar file."),
        fourwaves: y("Site template you can copy from last year. Own domain is Pro only.", S.fwPricing),
      },
      {
        label: "Questions and logic",
        luma: p("Basic questions; no conditional logic, nothing per ticket type.", S.luQuestions),
        portal: y("Form builder with logic and external data sheets.", S.ptForm),
        fourwaves: y("Any field, file uploads, conditional flows per role.", S.fwConditional),
      },
      {
        label: "Ticket types",
        luma: y("Types with sales windows and caps.", S.luTickets),
        portal: y("Ticket types with price and cap per event."),
        fourwaves: y("Types, add-ons, member rates; early-bird switches by date.", S.fwReg),
      },
      {
        label: "Picking parallel sessions",
        luma: n("No agenda or session picking; one ticket type per session is the workaround.", S.luMultiSession, S.luVsWhova),
        portal: y("Rank sessions, then a fair allocation; workshop booking with caps.", S.ptForm),
        fourwaves: p("Caps per session or workshop as add-ons; tracks are Pro only.", S.fwReg, S.fwPricing),
      },
      {
        label: "Waitlist",
        luma: p("Whole event only, not per ticket type.", S.luWaitlist),
        portal: y("Per workshop; the next person is promoted when a seat frees up."),
        fourwaves: p("Manual: an organizer accepts each person, who then pays.", S.fwWaitlist),
      },
      {
        label: "Discount codes",
        luma: y("Free, % or fixed; one ticket type or all of them.", S.luCoupons),
        portal: n("Not built."),
        fourwaves: y("Coupon codes.", S.fwCoupons),
      },
    ],
  },
  {
    title: "Payments",
    rows: [
      {
        label: "Card payments in CAD",
        luma: y("Stripe; CAD offered. Canada isn't on Luma's own country list.", S.luPaid),
        portal: p("Stripe checkout is built in the pilot; not connected yet.", S.ptPilot),
        fourwaves: y("7 gateways incl. Stripe and Moneris; money goes to our own account.", S.fwGateways),
      },
      {
        label: "Sales tax (HST)",
        luma: paid("Plus only; one rate for every event.", S.luTaxes),
        portal: n("Not built."),
        fourwaves: y("Tax rules per item.", S.fwTax),
      },
      {
        label: "Receipts and invoices",
        luma: y("Guests download their own; PDF in the confirmation email.", S.luInvoices),
        portal: n("Not built (Stripe's own receipt email only, once connected)."),
        fourwaves: y("Itemised invoices; registrants download their receipts.", S.fwReg),
      },
      {
        label: "Refunds",
        luma: y("Yes; Stripe's and Luma's fees are not returned.", S.luRefunds),
        portal: p("Marked by hand on the registration; money moves in Stripe."),
        fourwaves: y("Full or partial, and a refund can be undone.", S.fwRefunds),
      },
    ],
  },
  {
    title: "Program and speakers",
    rows: [
      {
        label: "Abstract and poster call",
        luma: n("Not offered.", S.luVsWhova),
        portal: n("Not built."),
        fourwaves: y("Word limits, deadline per type, book of abstracts. 50 a year free.", S.fwAbstracts, S.fwPricing),
      },
      {
        label: "Peer review",
        luma: n("Not offered.", S.luVsWhova),
        portal: n("Not built."),
        fourwaves: paid("Advanced plan: auto-assignment, blind review, conflict checks, scores.", S.fwReview, S.fwPricing),
      },
      {
        label: "Agenda",
        luma: n("No agenda.", S.luVsWhova),
        portal: y("Agenda, a personal page of each person's sessions, calendar files."),
        fourwaves: y("Conflict checker, bookmarks, printable booklet.", S.fwProgram),
      },
      {
        label: "Speaker details",
        luma: n("No speaker portal.", S.luVsBizzabo),
        portal: y("One link per speaker for headshot and bio; reviewed before publishing.", S.ptSpeakers),
        fourwaves: p("A speaker flow in the form; flags presenters who haven't registered.", S.fwConditional, S.fwUnregistered),
      },
      {
        label: "Posters and voting",
        luma: n("Not offered.", S.luVsWhova),
        portal: n("Not built."),
        fourwaves: p("Upvotes on every plan; online poster hall with video is listed as Pro.", S.fwVotes, S.fwPosters, S.fwPricing),
      },
    ],
  },
  {
    title: "On the day",
    rows: [
      {
        label: "Check-in",
        luma: y("QR and wallet pass; scan in the app. Check-in-only staff role is Plus.", S.luCheckin),
        portal: y("Training Week check-in and self check-in; QR on the confirmation.", S.ptCheckin),
        fourwaves: paid("Pro only: offline app, per-session check-in, volunteer role.", S.fwCheckin, S.fwPricing),
      },
      {
        label: "Badges and print",
        luma: paid("Badge printing is Enterprise; otherwise build them from the CSV.", S.luBadges),
        portal: y("Badges, table tents, agendas and print batches.", S.ptPrint),
        fourwaves: y("Avery sheets with a QR code; warns about missing fields.", S.fwBadges),
      },
      {
        label: "Attendance certificates",
        luma: u("None found in Luma's help centre.", S.luVsWhova),
        portal: n("Not built for events."),
        fourwaves: paid("Advanced plan: emailed or as a zip of PDFs.", S.fwCerts, S.fwPricing),
      },
      {
        label: "Streaming",
        luma: y("Creates Zoom or Meet links and tracks who joined.", S.luZoom),
        portal: p("Livecast streams it; the portal holds the quote, not the stream.", S.ptAv),
        fourwaves: p("Livestream links only; Zoom integration dropped Feb 2025.", S.fwPosters, S.fwChangelog),
      },
    ],
  },
  {
    title: "Email, data and language",
    rows: [
      {
        label: "Email and reminders",
        luma: y("Email/SMS blasts; automatic reminders 1 day and 1 hour before.", S.luBlasts),
        portal: y("Broadcast emails and reminders from our own mailbox."),
        fourwaves: p("Mass email; templates need Advanced; automation “soon”.", S.fwEmail, S.fwPricing),
      },
      {
        label: "Exports and API",
        luma: p("CSV free; API, Zapier and webhooks need Plus.", S.luExport, S.luApi),
        portal: y("CSV export, and the data is in our own database."),
        fourwaves: y("Excel exports; public API since March 2025.", S.fwAbstracts, S.fwChangelog),
      },
      {
        label: "French and English",
        luma: u("Not checked."),
        portal: p("Event pages are English only."),
        fourwaves: y("One site in both languages, picked by browser.", S.fwLanguages),
      },
      {
        label: "Data kept in Canada",
        luma: n("US servers only; PIPEDA terms need Enterprise.", S.luPrivacy),
        portal: y("Our own server in AWS Montréal."),
        fourwaves: y("Hosted in Québec; Stripe and video calls run through US processors.", S.fwSubprocessors),
      },
    ],
  },
];

/** Plans for the fee calculator. `planCad` is per year, `pct` is the platform's own cut. */
export interface FeePlan {
  app: AppKey;
  name: string;
  pct: number;
  planCad: number;
  planNote?: string;
  src: number[];
}
// Stripe Canada, domestic cards: 2.9% + CA$0.30 [47]. Every plan below pays it.
export const STRIPE_PCT = 0.029;
export const STRIPE_FIXED_CAD = 0.3;
// Luma Plus is US$708 a year (US$59 × 12, billed annually) and the page
// shows no currency code [26]. ESTIMATE: converted at 1.38 CAD per USD.
export const USD_TO_CAD_ESTIMATE = 1.38;
export const FEE_PLANS: FeePlan[] = [
  { app: "luma", name: "Luma Free", pct: 0.05, planCad: 0, src: [S.luPricing, S.stripe] },
  {
    app: "luma",
    name: "Luma Plus",
    pct: 0,
    planCad: Math.round(708 * USD_TO_CAD_ESTIMATE),
    planNote: "US$708/yr, estimated at 1.38",
    src: [S.luPricing, S.luPlus, S.stripe],
  },
  { app: "portal", name: "BHN Portal", pct: 0, planCad: 0, planNote: "server already paid", src: [S.stripe] },
  { app: "fourwaves", name: "Fourwaves Starter", pct: 0.03, planCad: 0, src: [S.fwPricing, S.stripe] },
  { app: "fourwaves", name: "Fourwaves Essential", pct: 0.03, planCad: 1199, planNote: "CA$1,199/yr", src: [S.fwPricing, S.stripe] },
  { app: "fourwaves", name: "Fourwaves Advanced", pct: 0.03, planCad: 2899, planNote: "CA$2,899/yr, peer review", src: [S.fwPricing, S.stripe] },
];

export const PRICING: Record<AppKey, { headline: string; src?: number[]; lines: { text: string; src?: number[] }[] }> = {
  luma: {
    headline: "Free with 5% of paid tickets, or Plus at $59/month",
    src: [S.luPricing],
    lines: [
      { text: "Plus: $59/month billed yearly or $69 month to month, 0% platform fee. No currency shown; likely USD.", src: [S.luPricing, S.luVsBizzabo] },
      { text: "Non-profits: 40% off Plus by emailing support.", src: [S.luNonprofit] },
      { text: "Extra admin seats $9–12/month each.", src: [S.luPlus] },
      { text: "Refunds don't return Stripe's or Luma's fees.", src: [S.luRefunds] },
    ],
  },
  portal: {
    headline: "Stripe's card fee only",
    src: [S.stripe],
    lines: [
      { text: "2.9% + CA$0.30 per domestic card; +0.8% for international cards.", src: [S.stripe] },
      { text: "Runs on the US$24/month server that already hosts the whole portal." },
      { text: "Missing pieces cost build time instead: discount codes, HST, receipts." },
    ],
  },
  fourwaves: {
    headline: "Free Starter, then CA$1,199 or CA$2,899 a year",
    src: [S.fwPricing],
    lines: [
      { text: "3% of card payments on every plan, on top of the gateway's fee; can be passed to registrants.", src: [S.fwPricing] },
      { text: "Unlimited registrations; abstracts capped at 50 / 100 / 300 a year.", src: [S.fwPricing] },
      { text: "Check-in, tracks, own domain: Pro, priced on request.", src: [S.fwPricing] },
      { text: "When a plan lapses the event drops to Starter: no emails, no edits.", src: [S.fwPricing] },
      { text: "Used by 1,300+ universities and societies, incl. the Canadian Society of Microbiologists and The Neuro; CSEE held its 2026 conference at U of T on it.", src: [S.fwStories, S.fwCsee] },
    ],
  },
};

export const IDEAS: {
  title: string;
  what: string;
  src: number[];
  fit: "Symposium" | "Training Week" | "Both";
  effort: "S" | "M" | "L";
  builds?: string;
}[] = [
  {
    title: "Flag speakers who haven't registered",
    what: "A tag on each speaker who has no registration yet, so nobody arrives without a badge.",
    src: [S.fwUnregistered],
    fit: "Symposium",
    effort: "S",
    builds: "Headshots & Bios",
  },
  {
    title: "One “your slot” email to every presenter",
    what: "Each presenter gets their own time and room from one send, with a warning first if any slot is missing.",
    src: [S.fwTimes],
    fit: "Both",
    effort: "S",
    builds: "Broadcast emails",
  },
  {
    title: "Missing-data check before printing",
    what: "Badges show “—” for a blank field, and a list of who is missing what appears before anything prints.",
    src: [S.fwBadges, S.fwPosterTags],
    fit: "Both",
    effort: "S",
    builds: "Print jobs",
  },
  {
    title: "Add to calendar per session",
    what: "Every session gets its own .ics, Google and Outlook button, and the confirmation email carries the file.",
    src: [S.fwChangelog],
    fit: "Training Week",
    effort: "S",
    builds: "Calendar files",
  },
  {
    title: "Early-bird price that switches itself",
    what: "Set the date once; the price changes at midnight with no one editing the ticket.",
    src: [S.fwReg],
    fit: "Symposium",
    effort: "S",
    builds: "Ticket types",
  },
  {
    title: "Volunteer check-in per session",
    what: "A volunteer role that can only check people in, per session, offline; then email the no-shows.",
    src: [S.fwCheckin],
    fit: "Training Week",
    effort: "M",
    builds: "Training Week check-in",
  },
  {
    title: "Pre-launch check",
    what: "Before registration opens, a scan of prices, dates, form and page text, sorted by severity with a link to fix each.",
    src: [S.fwAssistant],
    fit: "Both",
    effort: "M",
  },
  {
    title: "People's-choice poster vote",
    what: "Attendees upvote posters from their phone; the count picks a prize on the day.",
    src: [S.fwVotes],
    fit: "Symposium",
    effort: "M",
  },
  {
    title: "Poster board labels with QR",
    what: "Number, title and presenters on each board, with a QR code to the abstract, in three paper sizes.",
    src: [S.fwPosterTags],
    fit: "Symposium",
    effort: "S",
    builds: "Print jobs",
  },
];

export const EVENT_APPS = {
  readOn: "9 Dec 2026",
  verdict:
    "Keep registration on the BHN Portal: it is the only one of the three that handles Training Week's ranked session picking, and the only one where the data stays on our own server in Canada. It needs Stripe connected plus discount codes, HST and receipts first. Fourwaves is built for what neither of the others does: abstracts, peer review and posters. If the Symposium adds a poster call, run only that on Fourwaves' free Starter plan (50 abstracts a year) and keep registration here. The ideas below are mostly small builds on pages we already have.",
  verdictSrc: [S.ptPilot, S.fwPricing],
  groups: GROUPS,
  ideas: IDEAS,
  pricing: PRICING,
  sources: SOURCES,
};
