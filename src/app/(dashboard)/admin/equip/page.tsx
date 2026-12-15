/**
 * /admin/equip — review queue.
 *
 * Mirrors the layout of /admin/credit-applications so reviewers
 * who know that surface feel at home. Tab filter, table, per-row
 * "Review" links. Counts come from the same endpoint that lists
 * the apps.
 */
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCommitteeOrAdmin } from "@/lib/committees/membership";
import { prisma } from "@/lib/prisma";
import { ArrowRight, AlertTriangle, Rocket, Beaker, Mail, Lightbulb, PencilLine } from "lucide-react";
import { DSPageHeader } from "@/components/design-system/DSPageHeader";
import { DSSection } from "@/components/design-system/DSSection";
import { DSStatGrid, DSStat } from "@/components/design-system/DSStatGrid";
import { EquipDemoTools } from "@/components/admin/equip/EquipDemoTools";
import { DeleteApplicationButton } from "@/components/admin/equip/DeleteApplicationButton";
import { QuickReviewOverlay } from "@/components/admin/equip/QuickReviewOverlay";
import {
  STREAM_META, STATUS_META,
  type EquipStatus, type EquipStream,
} from "@/lib/equip/types";
import { institutionLabel } from "@/lib/equip/institutions";
import { applicantOf } from "@/lib/equip/applicant";
import { reviewScope } from "@/lib/equip/lift-review";
import { liftReviewLabel, LIFT_SPECIAL_REVIEW } from "@/lib/equip/lift-roles";
import { roundFor } from "@/lib/equip/rounds";
import { draftExpiresAt } from "@/lib/equip/draft-expiry";
import { NotifyDraftsButton } from "@/components/admin/equip/NotifyDraftsButton";

export const dynamic = "force-dynamic";

const TABS: { id: string; label: string }[] = [
  { id: "open",        label: "Open" },
  { id: "submitted",   label: "Submitted" },
  { id: "under_review",label: "Under review" },
  { id: "info_requested", label: "More info requested" },
  { id: "pre_screen_approved", label: "Pre-screen passed" },
  { id: "pre_screen_rejected", label: "Pre-screen not selected" },
  { id: "approved",    label: "Approved" },
  { id: "rejected",    label: "Not selected" },
  { id: "funded",      label: "Funded" },
  { id: "all",         label: "All" },
];

export default async function AdminEquipPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; stream?: string; round?: string }>;
}) {
  const session = await requireCommitteeOrAdmin(["equip_review"], ["equip_grant_reviewer"]).catch(() => null);
  if (!session) redirect("/dashboard");

  const params = await searchParams;
  const activeTab = TABS.find(t => t.id === params.status)?.id ?? "open";

  // Build the where clause manually since we want "open" =
  // submitted + under_review (a synthetic filter not stored as
  // a status value).
  const where = activeTab === "all"
    ? {}
    : activeTab === "open"
      ? { status: { in: ["submitted", "under_review"] } }
      : { status: activeTab };

  // Resilient: when the EquipApplication table is missing
  // (migration not yet provisioned), render the queue empty with
  // a banner instead of crashing.
  type QueueRow = {
    id: string;
    stream: string;
    applicationStage: string | null;
    status: string;
    requestedAmount: number | null;
    approvedAmount: number | null;
    institution: string | null;
    institutionOther: string | null;
    applicantType: string | null;
    createdAt: Date;
    submittedAt: Date | null;
    decidedAt: Date | null;
    fundedAt: Date | null;
    updatedAt: Date;
    /* Null for a public application — nobody signed in to file it.
       Read it through applicantOf() rather than here. */
    user: { id: string; name: string | null; email: string } | null;
    applicantName?: string | null;
    applicantEmail?: string | null;
    reviewer: { id: string; name: string | null } | null;
    draftNoticeSentAt?: Date | null;
  };
  let apps: QueueRow[] = [];
  let drafts: QueueRow[] = [];
  let counts: { status: string; _count: { _all: number } }[] = [];
  let totalFunded: { _sum: { approvedAmount: number | null } } = { _sum: { approvedAmount: 0 } };
  let tableMissing = false;
  /* The funding windows, so each submitted row can say which round it
     landed in. Small table, read whole — the queue is capped at 100
     rows and every one of them needs the same list. */
  const windows = await prisma.equipDeadline
    .findMany({ select: { stream: true, deadlineAt: true, cycleLabel: true }, orderBy: { deadlineAt: "asc" } })
    .catch(() => [] as { stream: string; deadlineAt: Date; cycleLabel: string | null }[]);
  const { scope, stream: selected, round, choices } = reviewScope(windows, params);
  const suffix = (selected ? "&stream=" + selected : "") + (round ? "&round=" + round : "");
  try {
    const columns = {
      id: true, stream: true, applicationStage: true, status: true,
      requestedAmount: true, approvedAmount: true,
      institution: true, institutionOther: true,
      applicantType: true,
      createdAt: true, submittedAt: true, decidedAt: true, fundedAt: true,
      updatedAt: true,
      user: { select: { id: true, name: true, email: true } },
      applicantName: true, applicantEmail: true,
      reviewer: { select: { id: true, name: true } },
      draftNoticeSentAt: true,
    } as const;
    [apps, drafts, counts] = await Promise.all([
      prisma.equipApplication.findMany({
        where: { ...scope, ...where },
        // Newest submission first. Ordering by status put every
        // "approved" above a submission that came in this morning,
        // which is the row a reviewer opening this page is looking for.
        orderBy: [{ submittedAt: "desc" }, { updatedAt: "desc" }],
        take: 100,
        select: columns,
      }),
      /*
       * Drafts, kept out of the queue and listed underneath it.
       *
       * A draft is not waiting on a reviewer — it is waiting on the
       * applicant — so it does not belong in a list somebody works
       * down. Ordered by when it was last touched: that is the
       * question a coordinator has before a deadline, who is still
       * writing and who stopped three weeks ago.
       */
      activeTab === "open"
        ? prisma.equipApplication.findMany({
            where: { ...scope, status: "draft" },
            orderBy: { updatedAt: "desc" },
            take: 100,
            select: columns,
          })
        : Promise.resolve([]),
      prisma.equipApplication.groupBy({
        by: ["status"], where: scope,
        _count: { _all: true },
      }),
    ]);
    totalFunded = await prisma.equipApplication.aggregate({
      where: { AND: [scope, { status: { in: ["approved", "funded"] } }] },
      _sum: { approvedAmount: true },
    });
  } catch (err) {
    const msg = (err as Error).message ?? "";
    console.error("[admin/equip] prisma query failed", {
      message: msg,
      name: (err as Error).name,
      stack: (err as Error).stack?.split("\n").slice(0, 5).join("\n"),
    });
    tableMissing = /does not exist|P2021|relation/i.test(msg);
  }

  const byStatus = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
  const totalOpen = (byStatus.submitted ?? 0) + (byStatus.under_review ?? 0);
  const totalApproved = (byStatus.approved ?? 0) + (byStatus.funded ?? 0);

  return (
    /* No max-width or padding of its own: the dashboard layout already
       supplies both (max-w-screen-2xl px-6), and a second constraint on
       top squeezed the applications table into a horizontal scrollbar on
       screens with room to spare — as well as opting this page out of the
       collapsed-rail wide mode, which lifts the layout cap entirely. Same
       bare wrapper the sibling EQUIP admin pages use. */
    <div className="space-y-6">
      {/* Back-link removed — the editorial hero owns the top of the
          page; the sidebar handles cross-page navigation. */}
      <DSPageHeader
        eyebrow="Admin · Equip pillar"
        title="Equip review queue"
        description={
          <>
            VentureConnect, VentureLift, and Innovation Fellowship submissions. Click a row to review, leave a note, and decide.
            {" "}For the program-management dashboard (apps in flight, stalled-app alerts, per-stream funnel),{" "}
            <Link href="/admin/equip/overview" className="text-amber-200 font-bold underline decoration-amber-200/60 underline-offset-2 hover:text-amber-100 transition-colors">open the Equip overview →</Link>
          </>
        }
      />

      {/* Quick action: the applicant-email gallery (VC + VL templates). */}
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/admin/equip/email-templates"
          className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-brand-700"
        >
          <Mail size={15} />
          <span className="font-extrabold tracking-tight">Email templates</span>
          <ArrowRight size={15} />
        </Link>
        <span className="text-[12px] text-muted">
          View, edit, and AI-rewrite every email applicants get — VentureConnect &amp; VentureLift, all lifecycle steps.
        </span>
      </div>

      {tableMissing && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 flex items-start gap-3">
          <AlertTriangle size={16} className="text-amber-700 mt-0.5 shrink-0" />
          <div className="text-[12px] text-amber-900 leading-relaxed">
            <p className="font-bold">EquipApplication table isn&apos;t provisioned yet.</p>
            <p className="mt-1">
              Migration <code className="font-mono bg-amber-100 px-1 rounded">20260620000000_equip_application_pipeline</code>{" "}
              hasn&apos;t run — likely because a prior attempt is marked failed in <code className="font-mono bg-amber-100 px-1 rounded">_prisma_migrations</code>.
              On Neon, run:
            </p>
            <pre className="bg-amber-900 text-amber-50 text-[11px] font-mono p-2 rounded mt-2 overflow-x-auto">
{`DELETE FROM "_prisma_migrations"
WHERE migration_name = '20260620000000_equip_application_pipeline';`}
            </pre>
            <p className="mt-2">Then redeploy. The queue will populate on the next request.</p>
          </div>
        </section>
      )}

      <form action="/admin/equip" className="flex flex-wrap items-end gap-3 text-sm">
        <input type="hidden" name="status" value={activeTab} />
        <label className="font-semibold">Stream
          <select name="stream" defaultValue={selected} className="mt-1 block bg-card-solid rounded-lg border border-line p-2">
            <option value="">All streams</option>
            {Object.entries(STREAM_META).map(([id, meta]) => <option key={id} value={id}>{meta.name}</option>)}
          </select>
        </label>
        <label className="font-semibold">VentureLift round
          <select name="round" defaultValue={round ?? ""} className="mt-1 block bg-card-solid rounded-lg border border-line p-2">
            <option value="">All rounds</option>
            {choices.map(n => <option key={n} value={n}>Round {n}</option>)}
          </select>
        </label>
        <button className="rounded-lg px-4 py-2 bg-brand-600 text-white font-bold">Filter</button>
        <Link className="py-2 underline" href="/admin/equip">Reset</Link>
        <Link className="py-2 underline sm:ml-auto" href="/apply/venture-lift">VentureLift pre-screening form</Link>
      </form>

      <DSStatGrid>
        <DSStat label="Open" value={totalOpen} help="submitted + under review" tone="amber" />
        <DSStat label="Approved" value={totalApproved} help="approved + funded" tone="emerald" />
        <DSStat label="Funded $" value={`$${(totalFunded._sum.approvedAmount ?? 0).toLocaleString()}`} help="total approved amount" tone="violet" />
        <DSStat label="Drafts" value={byStatus.draft ?? 0} help="not yet submitted" tone="brand" />
      </DSStatGrid>

      {/* Tab filter */}
      <div className="flex flex-wrap items-center gap-1.5">
        {TABS.filter(tab => !selected || selected === "venture_lift" || !tab.id.startsWith("pre_screen")).map((tab) => {
          const isActive = tab.id === activeTab;
          const count = tab.id === "open"
            ? totalOpen
            : tab.id === "all"
              ? Object.values(byStatus).reduce((a, b) => a + b, 0)
              : (byStatus[tab.id] ?? 0);
          return (
            <Link
              key={tab.id}
              href={`/admin/equip?status=${tab.id}${suffix}`}
              className={
                "inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full ring-1 transition-colors " +
                (isActive
                  ? "bg-brand-600 text-white ring-brand-700"
                  : "bg-card-solid text-fg ring-line hover:bg-elevated")
              }
            >
              {tab.label}
              <span className={"text-[10px] tabular-nums font-bold " + (isActive ? "text-white/70" : "text-muted")}>
                {count}
              </span>
            </Link>
          );
        })}
      </div>

      <DSSection eyebrow="Most-recent first" title="Applications" icon={<Rocket size={14} className="text-brand-600" />}>
        {apps.length === 0 ? (
          <p className="text-sm text-subtle">No applications in this view.</p>
        ) : (
          /* Container query, not viewport breakpoints: what decides
             whether a column fits is the width of THIS box, and that
             changes with the sidebar (expanded / collapsed rail / wide
             mode) at a fixed viewport width. Keyed to the viewport, the
             table both overflowed at 1280 with the rail out and hid
             columns at 1440 with room to spare. overflow-x-auto stays as
             the last resort for genuinely narrow screens. */
          <div className="@container rounded-xl border border-line overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-elevated text-subtle">
                <tr>
                  {/* Columns drop out narrowest-value-first as the
                      viewport tightens, so the four that carry the
                      decision — who, which stream, where it stands, and
                      the actions — never get pushed under a scrollbar.
                      Institution and Reviewer also read on the row's own
                      review page; Submitted is the least load-bearing of
                      the three. */}
                  <th className="text-left px-2.5 py-2">Applicant</th>
                  <th className="text-left px-2.5 py-2">Stream</th>
                  <th className="hidden @6xl:table-cell text-left px-2.5 py-2">Institution</th>
                  <th className="text-right px-2.5 py-2">Amount</th>
                  <th className="hidden @4xl:table-cell text-left px-2.5 py-2">Submitted / started</th>
                  <th className="hidden @6xl:table-cell text-left px-2.5 py-2">Reviewer</th>
                  <th className="text-left px-2.5 py-2">Status</th>
                  {/* Review and Delete are two columns, not two buttons in
                      one cell. They were 8px apart — a plain text link
                      beside a solid red destructive button — so the
                      cursor going for the thing you do fifty times a day
                      passed over the thing you do never. A column of
                      space between them costs nothing and removes the
                      whole class of mistake. */}
                  <th className="text-right px-2.5 py-2">Review</th>
                  <th className="text-right px-2.5 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => {
                  const liftLabel = a.stream === "venture_lift" && a.applicationStage !== "full_app"
                    ? liftReviewLabel(a.applicantType) : null;
                  // Defensive lookups — see equip/page.tsx for rationale.
                  const meta = STATUS_META[a.status as EquipStatus] ?? { label: a.status, tone: "neutral" as const };
                  const stream = STREAM_META[a.stream as EquipStream] ?? { name: a.stream, blurb: "", cadence: "", bestFor: "" };
                  return (
                    <tr key={a.id} className="border-t border-line">
                      <td className="px-2.5 py-2">
                        {/* The address is the widest thing in the row and
                            can't wrap, so it set the table's minimum
                            width on its own. Truncated with the full
                            value on hover — the name is the identifier
                            here, and the review page shows the address in
                            full. */}
                        <p className="max-w-[10rem] @4xl:max-w-[13rem] truncate text-fg font-semibold">{applicantOf(a).name}</p>
                        <p className="max-w-[10rem] @4xl:max-w-[13rem] truncate text-[10px] text-subtle" title={applicantOf(a).email}>
                          {applicantOf(a).email}
                        </p>
                        {liftLabel && <p className={"mt-1 max-w-[13rem] text-xs " +
                          (a.applicantType === LIFT_SPECIAL_REVIEW
                            ? "font-semibold text-amber-800 dark:text-amber-300" : "text-muted")}>
                          {liftLabel}
                        </p>}
                      </td>
                      <td className="px-2.5 py-2">
                        <span className="inline-flex items-center gap-1.5 text-xs text-fg">
                          {a.stream === "venture_lift"
                            ? <Rocket size={11} />
                            : a.stream === "innovation_fellowship"
                              ? <Lightbulb size={11} />
                              : <Beaker size={11} />}
                          {stream.name}
                        </span>
                        {/* Which round it landed in — the window that was
                            still open when they pressed submit. Under the
                            stream because it only means anything with the
                            stream beside it: Round 6 is VentureLift's, and
                            September 2026 is VentureConnect's. */}
                        {a.submittedAt && (() => {
                          const r = roundFor(a.stream, a.submittedAt, windows);
                          return r ? (
                            <span
                              className="mt-0.5 block text-[10px] font-semibold text-muted"
                              title={`Judged against the ${r.label} deadline`}
                            >
                              {r.label}
                            </span>
                          ) : (
                            <span className="mt-0.5 block text-[10px] text-subtle" title="Submitted after the last published deadline — no round is open for it yet">
                              no round open
                            </span>
                          );
                        })()}
                      </td>
                      <td className="hidden @6xl:table-cell px-2.5 py-2 text-muted">
                        {/* truncate needs a block box with a width — on
                            the <td> itself it does nothing, which is why
                            long institution names were setting the
                            table's minimum width. */}
                        <span
                          className="block max-w-[9rem] truncate"
                          title={institutionLabel(a.institution, a.institutionOther)}
                        >
                          {institutionLabel(a.institution, a.institutionOther)}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 text-right tabular-nums font-mono text-fg">
                        {a.approvedAmount
                          ? `$${a.approvedAmount.toLocaleString()}`
                          : a.requestedAmount
                            ? `$${a.requestedAmount.toLocaleString()}`
                            : "—"}
                      </td>
                      <td className="hidden @4xl:table-cell px-2.5 py-2 font-mono text-[10px] text-subtle whitespace-nowrap">
                        {a.submittedAt ? (
                          day(a.submittedAt)
                        ) : (
                          // A draft has no submission date; what it has is
                          // when somebody started it and when they last
                          // touched it, which is the pair that says whether
                          // it is alive.
                          <>
                            {day(a.createdAt)}
                            <span className="block text-subtle/80">changed {day(a.updatedAt)}</span>
                          </>
                        )}
                      </td>
                      <td className="hidden @6xl:table-cell px-2.5 py-2 text-muted">{a.reviewer?.name ?? "—"}</td>
                      <td className="px-2.5 py-2">
                        <StatusBadge tone={meta.tone} label={meta.label} />
                      </td>
                      <td className="px-2.5 py-2 text-right">
                        {/* Opens over the queue rather than navigating, so
                            working down the list doesn't mean losing your
                            place on every back-press. The overlay carries
                            a "Full page" link for the rest. */}
                        {a.stream === "venture_lift" && !a.user
                          ? <Link href={`/admin/equip/${a.id}`} className="font-bold underline">Review</Link>
                          : <QuickReviewOverlay applicationId={a.id} applicantName={applicantOf(a).name ?? "This applicant"} />}
                      </td>
                      <td className="px-2.5 py-2 pl-6 text-right">
                        <DeleteApplicationButton
                          applicationId={a.id}
                          applicantName={applicantOf(a).name ?? "This applicant"}
                          status={a.status}
                          approvedAmount={a.approvedAmount}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DSSection>

      {drafts.length > 0 && (
        <DSSection
          eyebrow="Last change first"
          title={`Drafts — ${drafts.length} started, none submitted`}
          icon={<PencilLine size={14} className="text-amber-600" />}
        >
          <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-prose text-[12px] text-muted">
              Nobody is waiting on a reviewer for these: the applicant has started one and not sent it.
              Each is emailed its link when it is started, and <strong className="text-fg">removed two weeks after that email</strong> if
              still unsubmitted. A draft that was never told is never removed.
            </p>
            <NotifyDraftsButton untold={drafts.filter((d) => !d.user && !d.draftNoticeSentAt).length} />
          </div>
          <div className="@container rounded-xl border border-line overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-elevated text-subtle">
                <tr>
                  <th className="text-left px-2.5 py-2">Applicant</th>
                  <th className="text-left px-2.5 py-2">Stream</th>
                  <th className="hidden @4xl:table-cell text-left px-2.5 py-2">Started</th>
                  <th className="text-left px-2.5 py-2">Last changed</th>
                  <th className="text-left px-2.5 py-2">Removed</th>
                  <th className="text-right px-2.5 py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {drafts.map((d) => {
                  const who = applicantOf(d);
                  return (
                    <tr key={d.id} className="hover:bg-elevated/60">
                      <td className="px-2.5 py-2">
                        <span className="block font-semibold text-fg">{who.name ?? "—"}</span>
                        <span className="block text-[10px] text-muted">{who.email ?? "no address"}</span>
                      </td>
                      <td className="px-2.5 py-2 text-muted">{STREAM_META[d.stream as EquipStream]?.name ?? d.stream}</td>
                      <td className="hidden @4xl:table-cell px-2.5 py-2 font-mono text-[10px] text-subtle whitespace-nowrap">
                        {day(d.createdAt)}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-[10px] text-subtle whitespace-nowrap">
                        {day(d.updatedAt)}
                        <span className="block text-subtle/80">{sinceWords(d.updatedAt)}</span>
                      </td>
                      <td className="px-2.5 py-2 whitespace-nowrap">
                        {d.draftNoticeSentAt ? (() => {
                          const at = draftExpiresAt(d.draftNoticeSentAt);
                          const left = Math.ceil((at.getTime() - Date.now()) / 86_400_000);
                          return (
                            <span className={`font-mono text-[10px] ${left <= 3 ? "font-bold text-amber-700" : "text-subtle"}`}>
                              {day(at)}
                              <span className="block font-sans text-subtle/80">{left <= 0 ? "tonight" : `in ${left} day${left === 1 ? "" : "s"}`}</span>
                            </span>
                          );
                        })() : (
                          <span className="text-[10px] text-subtle" title="Never emailed its link, so it is not removed">not told · kept</span>
                        )}
                      </td>
                      <td className="px-2.5 py-2 text-right">
                        <DeleteApplicationButton
                          applicationId={d.id}
                          applicantName={who.name ?? "This applicant"}
                          status={d.status}
                          approvedAmount={d.approvedAmount}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </DSSection>
      )}

      <EquipDemoTools />
    </div>
  );
}

/** One date, as a date — the table is read down a column, not in prose. */
const day = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "short", day: "numeric" }).format(d);

/** "yesterday", "3 days ago" — how dead a draft is, without doing the arithmetic. */
function sinceWords(d: Date, now: Date = new Date()): string {
  const days = Math.floor((now.getTime() - d.getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 31) return `${days} days ago`;
  const months = Math.round(days / 30);
  return months === 1 ? "a month ago" : `${months} months ago`;
}

function StatusBadge({ tone, label }: { tone: string; label: string }) {
  const toneClass =
    tone === "emerald" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" :
    tone === "amber"   ? "bg-amber-50 text-amber-800 ring-amber-200" :
    tone === "rose"    ? "bg-rose-50 text-rose-800 ring-rose-200" :
    tone === "violet"  ? "bg-violet-50 text-violet-800 ring-violet-200" :
    tone === "brand"   ? "bg-brand-50 text-brand-800 ring-brand-200" :
                         "bg-elevated text-muted ring-line";
  return (
    <span className={"inline-flex items-center text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ring-1 ring-inset " + toneClass}>
      {label}
    </span>
  );
}
