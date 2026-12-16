"use client";
import { useState, useSyncExternalStore } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  ClipboardList,
  FileText,
  FlaskConical,
  LayoutDashboard,
  RotateCcw,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { LogoMark } from "@/components/ui/Logo";
import {
  documents,
  sections,
  streams,
  titles,
  type Stream,
  type FileInfo,
  type Answers,
} from "@/lib/experience/applications";
import {
  emptyCounts,
  encodeReview,
  parseReview,
  queueRow,
  queueStages,
  type Stage,
} from "@/lib/experience/queue";
import { AdminDashboard } from "./AdminDashboard";
import { ApplicationSummary } from "./ApplicationSummary";
import { ExperienceForm } from "./ExperienceForm";
import { ReviewSheet } from "./ReviewSheet";

type Example = {
  id: string;
  stream: Stream;
  answers: Answers;
  files: FileInfo[];
  attested?: boolean;
  revision: number;
  step: Stage | "draft" | "signing";
  signed: string[];
  note: string;
  date: string;
};
const icon = { "short-term": FileText, "long-term": ClipboardList, mobility: Award };
const description = {
  "short-term": "Up to one month, including travel and accommodation.",
  "long-term": "Four or six months, with optional Mobility support.",
  mobility: "Travel and accommodation for an industry internship.",
};
const cycle = "Test cycle";

function sample(stream: Stream, index: number): Example {
  const name = ["Alex Sample", "Taylor Example", "Sam Demo", "Jordan Sample", "Robin Example", "Avery Demo"][
    index
  ];
  const answers: Answers = {
    name,
    email: "test" + index + "@example.org",
    months: "4",
    start: "2027-01-01",
    end: stream === "short-term" ? "2027-01-31" : "2027-04-30",
    phone: "416-555-0100",
    position: "PhD student",
    homePI: "Home Supervisor",
    hostPI: "Host Supervisor",
    host: "Example Institute",
    homeFaculty: "Science",
    hostFaculty: "Engineering",
    site: "Example Training Centre",
    title: "Industry skills exchange",
    destination: "Within Canada",
    mobility: "Yes",
    travel: "Yes",
    Rail: String(240 + index * 40),
    housing: "No",
  };
  for (const f of sections(stream, answers, false).flatMap((g) => g.fields)) {
    if (!f.optional && !answers[f.id])
      answers[f.id] =
        f.options?.[0] ??
        (f.type === "check" ? "yes" : f.type === "email" ? f.id + "@example.org" : "Sample response");
  }
  const step = index < 3 ? "draft" : index === 3 ? "submitted" : index === 4 ? "under_review" : "reviewed";
  return {
    stream,
    id: "sample-" + index,
    answers,
    files: documents(stream, answers).map((d) => ({ slot: d.slot, name: "Sample-" + d.slot + ".pdf" })),
    step,
    signed: [],
    revision: index < 3 ? 0 : 1,
    note: step === "reviewed" ? "Sample assessment completed." : "",
    date: "2026-12-" + (17 - index) + "T16:30:00Z",
  };
}
const examples = () => [...streams, ...streams].map(sample);
function subscribe(f: () => void) {
  window.addEventListener("hashchange", f);
  return () => window.removeEventListener("hashchange", f);
}
function route() {
  return (
    window.location.hash.slice(1) ||
    (window.location.pathname.endsWith("/dashboard.html") ? "dashboard" : "forms")
  );
}

// Deliberately in memory: no production API, mailbox, storage or document access.
export function ExperienceSandbox({ standalone = false }: { standalone?: boolean }) {
  const [items, setItems] = useState(examples);
  const page = useSyncExternalStore(subscribe, route, () => "forms");
  const reviewing = page.startsWith("review/");
  const current = reviewing
    ? items.find((r) => r.id === page.slice(7) && r.step in queueStages)
    : items.slice(0, 3).find((r) => r.stream === page);
  const dashboard = reviewing || page === "dashboard";
  const update = (entry: Example, patch: Partial<Example>) =>
    setItems((prev) => prev.map((r) => (r.id === entry.id ? { ...r, ...patch } : r)));
  const rows = items
    .flatMap((r) =>
      r.step === "draft" || r.step === "signing"
        ? []
        : [queueRow(r.id, r.stream, cycle, r.step, new Date(r.date), r.answers, r.step !== "submitted")],
    )
    .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
  const pipelines = streams.map((stream) => {
    const counts = emptyCounts();
    for (const item of items)
      if (item.stream === stream && (item.step !== "draft" || item.revision)) counts[item.step]++;
    return { stream, open: false, cycle, counts };
  });
  return (
    <main className="flat-ui mx-auto w-full max-w-6xl space-y-5 p-4 text-fg sm:p-7">
      {standalone && (
        <div className="flex items-center gap-2 text-lg font-semibold">
          <LogoMark />
          BHN Portal <span className="text-sm font-medium text-muted">/ EXPERIENCE</span>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-amber-300 bg-linear-to-r from-amber-50 to-transparent px-4 py-2 text-sm text-amber-950">
        <span>
          <FlaskConical className="mr-2 inline" size={16} />
          <b>Test only.</b> Use fictional details. No emails, uploads or real submissions. Refresh resets the
          test.
        </span>
        <button
          type="button"
          onClick={() => {
            setItems(examples());
            location.hash = "forms";
          }}
          className="inline-flex items-center gap-1 font-semibold"
        >
          <RotateCcw size={14} />
          Reset test
        </button>
      </div>
      <nav
        className="flex flex-wrap gap-4 border-b border-line text-sm font-semibold"
        aria-label="Test views"
      >
        <a
          className={
            "flex items-center gap-2 pb-2 " +
            (!dashboard ? "border-b-2 border-brand-600 text-brand-700" : "text-muted")
          }
          href="#forms"
        >
          <FileText size={16} />
          Applicant forms
        </a>
        <a
          className={
            "flex items-center gap-2 pb-2 " +
            (dashboard ? "border-b-2 border-brand-600 text-brand-700" : "text-muted")
          }
          href="#dashboard"
        >
          <LayoutDashboard size={16} />
          Admin dashboard
        </a>
      </nav>
      {current ? (
        <section key={current.id} className="mx-auto max-w-6xl space-y-5">
          <a
            className="inline-flex items-center gap-1 text-sm text-brand-700"
            href={reviewing ? "#dashboard" : "#forms"}
          >
            <ArrowLeft size={16} />
            {reviewing ? "All applications" : "All forms"}
          </a>
          <h1 className="text-2xl font-bold">{titles[current.stream]}</h1>
          {!reviewing && current.step === "draft" ? (
            <ExperienceForm
              stream={current.stream}
              cycle={cycle}
              expansion={false}
              revision={current.revision}
              files={current.files}
              initial={current.answers}
              hasAttestation={current.attested}
              onTestSave={(answers, prepare, revision, files, attested) => {
                update(current, { answers, revision, files, attested, step: prepare ? "signing" : "draft" });
                if (prepare) window.scrollTo(0, 0);
              }}
            />
          ) : (
            <>
              {reviewing ? (
                <ReviewSheet
                  sample
                  id={current.id}
                  stream={current.stream}
                  cycle={cycle}
                  stage={current.step as Stage}
                  access={current.step === "submitted" ? "available" : "mine"}
                  answers={current.answers}
                  files={current.files}
                  submittedAt={current.date}
                  signed={(current.stream === "mobility"
                    ? ["Applicant"]
                    : ["Applicant", "Home supervisor", "Host supervisor"]
                  ).map((role) => ({ role, at: current.date }))}
                  review={parseReview(current.note)}
                  action={(form) => {
                    const op = form.get("action");
                    const note = encodeReview({
                      assessment: String(form.get("note") ?? "").trim(),
                      notes: JSON.parse(String(form.get("notes") || "[]")),
                    });
                    update(
                      current,
                      op === "claim"
                        ? { step: "under_review" }
                        : op === "release"
                          ? { step: "submitted" }
                          : op === "save"
                            ? { note }
                            : { step: "reviewed", note },
                    );
                  }}
                />
              ) : current.step === "signing" ? (
                <div className="space-y-3">
                  <h2 className="font-semibold">Simulated signatures · Revision {current.revision}</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    {(current.stream === "mobility"
                      ? ["Applicant"]
                      : ["Applicant", "Home supervisor", "Host supervisor"]
                    ).map((role, i) => (
                      <Button
                        key={role}
                        variant={current.signed.includes(role) ? "secondary" : "outline"}
                        disabled={
                          current.signed.includes(role) || (i > 0 && !current.signed.includes("Applicant"))
                        }
                        onClick={() => update(current, { signed: [...current.signed, role] })}
                      >
                        {current.signed.includes(role) ? (
                          <>
                            <Check size={15} />
                            {role}
                          </>
                        ) : (
                          "Simulate " + role.toLowerCase()
                        )}
                      </Button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      disabled={current.signed.length !== (current.stream === "mobility" ? 1 : 3)}
                      onClick={() => {
                        update(current, { step: "submitted", date: new Date().toISOString() });
                        location.hash = "dashboard";
                      }}
                    >
                      Submit test application
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() =>
                        update(current, {
                          signed: [],
                          step: "draft",
                          attested: false,
                          revision: current.revision + 1,
                        })
                      }
                    >
                      Edit and clear signatures
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="font-semibold">Test application submitted.</p>
              )}
              {!reviewing && (
                <ApplicationSummary
                  sample
                  id={current.id}
                  stream={current.stream}
                  files={current.files}
                  answers={current.answers}
                />
              )}
            </>
          )}
        </section>
      ) : dashboard ? (
        <>
          <h1 className="text-2xl font-bold">Application dashboard</h1>
          <AdminDashboard
            preview
            pipelines={pipelines}
            initial={{ rows, total: rows.length }}
            loadAction={async ({ search, stream, stage }) => {
              const filtered = rows.filter(
                (r) =>
                  (!stream || r.stream === stream) &&
                  (!stage || r.stage === stage) &&
                  (r.name + " " + r.institution).toLowerCase().includes(search.toLowerCase()),
              );
              return { rows: filtered, total: filtered.length };
            }}
          />
        </>
      ) : (
        <>
          <h1 className="text-2xl font-bold">Test an EXPERIENCE application</h1>
          <div className="grid border-y border-line-strong md:grid-cols-3 md:divide-x md:divide-line-strong">
            {items.slice(0, 3).map((r) => {
              const Icon = icon[r.stream];
              return (
                <a
                  key={r.id}
                  href={"#" + r.stream}
                  className="group flex flex-col items-start gap-3 border-b border-line p-5 transition-colors last:border-b-0 hover:bg-linear-to-b hover:from-brand-50 hover:to-transparent md:border-b-0"
                >
                  <Icon size={24} className="text-brand-700" />
                  <h2 className="text-lg font-semibold">{titles[r.stream]}</h2>
                  <p className="text-sm text-muted">{description[r.stream]}</p>
                  <span className="mt-auto inline-flex items-center gap-2 pt-3 text-sm font-semibold text-brand-700">
                    {r.step === "draft"
                      ? r.revision
                        ? "Resume draft"
                        : "Open sample form"
                      : r.step === "signing"
                        ? "Continue signing"
                        : "View submission"}
                    <ArrowRight size={16} />
                  </span>
                </a>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
