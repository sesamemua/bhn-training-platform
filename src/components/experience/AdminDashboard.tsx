"use client";
import { useState } from "react";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FilePenLine,
  Inbox,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Field";
import { ApplicationActions } from "./ApplicationActions";
import { adminPath, titles, formatCAD } from "@/lib/experience/applications";
import {
  initialFilters,
  queueStages,
  pageSize,
  type Filters,
  type QueuePage,
  type Pipeline,
} from "@/lib/experience/queue";

type Props = {
  pipelines: Pipeline[];
  initial: QueuePage;
  loadAction: (filters: Filters) => Promise<QueuePage>;
  deleteAction: (id: string) => Promise<string>;
};

export function AdminDashboard({ pipelines, initial, loadAction, deleteAction }: Props) {
  const [filters, setFilters] = useState(initialFilters);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState(initial);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  async function filter(patch: Partial<Filters>) {
    if (pending) return;
    const next = { ...filters, page: 0, search: search.trim(), ...patch };
    setError(false);
    setPending(true);
    try {
      const page = await loadAction(next);
      setResults(page);
      setFilters(next);
    } catch {
      setError(true);
    } finally {
      setPending(false);
    }
  }
  const count = (key: keyof Pipeline["counts"]) => pipelines.reduce((t, p) => t + p.counts[key], 0);
  const pages = Math.ceil(results.total / pageSize);
  return (
    <div className="min-w-0 space-y-6">
      <dl className="grid grid-cols-2 border-y border-line-strong sm:grid-cols-4 sm:divide-x sm:divide-line-strong">
        {[
          {
            icon: <FilePenLine size={14} />,
            label: "In progress",
            value: count("draft") + count("signing"),
            help: count("draft") + " drafts · " + count("signing") + " signing",
            tone: "text-fg",
          },
          {
            icon: <Inbox size={14} />,
            label: "Submitted",
            value: count("submitted"),
            help: "Awaiting a reviewer",
            tone: "text-amber-700",
          },
          {
            icon: <ClipboardCheck size={14} />,
            label: "Under review",
            value: count("under_review"),
            help: "Assigned to staff",
            tone: "text-violet-700",
          },
          {
            icon: <CheckCircle2 size={14} />,
            label: "Reviewed",
            value: count("reviewed"),
            help: "Assessment complete",
            tone: "text-emerald-700",
          },
        ].map((stat) => (
          <div key={stat.label} className="bg-linear-to-b from-elevated/60 to-transparent px-4 py-3">
            <dt className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
              {stat.icon}
              {stat.label}
            </dt>
            <dd className={"text-2xl font-bold tabular-nums " + stat.tone}>{stat.value}</dd>
            <dd className="text-xs text-subtle">{stat.help}</dd>
          </div>
        ))}
      </dl>
      <section
        aria-label="Filter by stream"
        className="grid border-b border-line-strong md:grid-cols-3 md:divide-x md:divide-line-strong"
      >
        {pipelines.map(({ stream, counts, open, cycle }) => {
          const active = filters.stream === stream;
          return (
            <button
              type="button"
              key={stream}
              aria-pressed={active}
              disabled={pending}
              className={
                "flex min-w-0 flex-col gap-2 border-b-2 p-3 text-left text-sm transition-colors hover:border-b-brand-500 " +
                (active
                  ? "border-b-brand-600 bg-linear-to-b from-brand-50 to-transparent text-brand-900"
                  : "border-b-transparent")
              }
              onClick={() => filter({ stream: active ? "" : stream })}
            >
              <span className="flex w-full flex-wrap items-start justify-between gap-1">
                <strong className="max-w-52">{titles[stream]}</strong>
                <span
                  className={
                    "px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider " +
                    (open ? "bg-emerald-100 text-emerald-900" : "bg-raised text-muted")
                  }
                >
                  {open ? "Open" : "Closed"}
                </span>
              </span>
              <span className="mt-auto text-xs [overflow-wrap:anywhere]">{cycle || "No active intake"}</span>
              <span className="text-xs">
                <b>{counts.submitted + counts.under_review + counts.reviewed}</b> received ·{" "}
                <b>{counts.submitted}</b> unassigned
              </span>
            </button>
          );
        })}
      </section>
      <section aria-labelledby="queue" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="queue" className="text-lg font-bold">
            Applications{" "}
            <span className="text-muted" aria-live="polite">
              ({results.total})
            </span>
          </h2>
          <form
            role="search"
            className="flex w-full flex-wrap gap-2 sm:w-auto"
            onSubmit={(e) => {
              e.preventDefault();
              filter({});
            }}
          >
            <Select
              aria-label="Review status"
              className="w-full sm:w-44"
              disabled={pending}
              value={filters.stage}
              onChange={(e) => filter({ stage: e.target.value as Filters["stage"] })}
            >
              <option value="">All statuses</option>
              {Object.entries(queueStages).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </Select>
            <Input
              type="search"
              aria-label="Name or organization"
              placeholder="Name or organization"
              value={search}
              maxLength={120}
              disabled={pending}
              className="min-w-0 flex-1 sm:w-56 sm:flex-none"
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button loading={pending} aria-label="Search applications" title="Search applications">
              <Search size={16} />
            </Button>
          </form>
        </div>
        {(filters.stream || filters.stage || filters.search) && (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {[
              filters.stream && titles[filters.stream],
              filters.stage && queueStages[filters.stage],
              filters.search,
            ]
              .filter(Boolean)
              .join(" · ")}
            <Button
              variant="ghost"
              size="sm"
              disabled={pending}
              onClick={() => {
                setSearch("");
                filter(initialFilters);
              }}
            >
              Clear filters
            </Button>
          </div>
        )}
        {error && <p role="alert">Could not refresh the queue. Try again.</p>}
        <div aria-busy={pending} className="divide-y divide-line border-y border-line">
          <div className="hidden grid-cols-[1fr_11rem] gap-3 bg-linear-to-r from-elevated to-transparent text-[10px] font-bold uppercase tracking-[0.22em] text-muted lg:grid">
            <div className="grid grid-cols-[1.3fr_1.25fr_1fr_1fr_1fr] gap-3 px-3 py-2">
              <span>Applicant</span>
              <span>Stream</span>
              <span>Received</span>
              <span>Requested</span>
              <span>Status</span>
            </div>
            <span className="px-3 py-2 text-right">Actions</span>
          </div>
          {results.rows.map((r) => (
            <div
              key={r.id}
              className="grid grid-cols-1 items-center hover:bg-raised lg:grid-cols-[1fr_11rem] lg:gap-3"
            >
              <a
                href={adminPath + "?id=" + encodeURIComponent(r.id)}
                className="grid grid-cols-2 items-center gap-2 px-3 py-3 text-sm [overflow-wrap:anywhere] lg:grid-cols-[1.3fr_1.25fr_1fr_1fr_1fr] lg:gap-3"
              >
                <span className="min-w-0">
                  <strong className="text-brand-700">{r.name}</strong>
                  <span className="block text-xs text-muted">{r.institution}</span>
                </span>
                <span>
                  {titles[r.stream]}
                  <span className="block text-xs text-muted">{r.cycle}</span>
                </span>
                <time dateTime={r.submittedAt}>
                  {new Date(r.submittedAt).toLocaleDateString("en-CA", {
                    timeZone: "America/Toronto",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </time>
                <span className="font-semibold tabular-nums">{formatCAD(r.requested)}</span>
                <span className="col-span-2 flex items-center justify-between gap-2 lg:col-span-1">
                  <span
                    className={
                      "px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider " +
                      (r.stage === "reviewed"
                        ? "bg-emerald-100 text-emerald-900"
                        : r.stage === "under_review"
                          ? "bg-indigo-100 text-indigo-900"
                          : "bg-amber-100 text-amber-900")
                    }
                  >
                    {queueStages[r.stage]}
                    {r.mine && r.stage === "under_review" ? " · You" : ""}
                  </span>
                  <ChevronRight size={16} aria-hidden />
                </span>
              </a>
              <span className="flex justify-end px-3 pb-3 lg:pb-0">
                <ApplicationActions
                  id={r.id}
                  name={r.name}
                  deleteAction={deleteAction}
                  onDeleted={() =>
                    setResults((now) => ({
                      total: now.total - 1,
                      rows: now.rows.filter((x) => x.id !== r.id),
                    }))
                  }
                />
              </span>
            </div>
          ))}
          {!results.rows.length && (
            <p className="py-8 text-center text-sm text-muted">
              {filters.search || filters.stream || filters.stage
                ? "No applications match these filters."
                : "No applications have been submitted."}
            </p>
          )}
        </div>
        {(pages > 1 || filters.page > 0) && (
          <nav aria-label="Application pages" className="flex items-center justify-end gap-2 text-sm">
            <Button
              variant="outline"
              size="sm"
              disabled={pending || !filters.page}
              onClick={() => filter({ page: filters.page - 1 })}
            >
              <ChevronLeft size={14} />
              Previous
            </Button>
            {filters.page + 1} / {Math.max(pages, filters.page + 1)}
            <Button
              variant="outline"
              size="sm"
              disabled={pending || filters.page + 1 >= pages}
              onClick={() => filter({ page: filters.page + 1 })}
            >
              Next
              <ChevronRight size={14} />
            </Button>
          </nav>
        )}
      </section>
    </div>
  );
}
