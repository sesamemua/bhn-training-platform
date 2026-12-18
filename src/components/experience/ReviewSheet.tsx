"use client";

import { useState, type ReactNode } from "react";
import { Check, Download, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Field";
import {
  documents,
  sections,
  stepsOf,
  titles,
  wordsIn,
  type Answers,
  type FileInfo,
  type Stream,
} from "@/lib/experience/applications";
import { queueStages, type Review, type ReviewNote, type Stage } from "@/lib/experience/queue";
import { Funding } from "./ApplicationSummary";
import { ListingQuote, ListingValue } from "./ListingQuote";
import { listingSlot } from "@/lib/experience/listing";

type Props = {
  id: string;
  sample?: boolean;
  stream: Stream;
  cycle: string;
  stage: Stage;
  access: "available" | "mine" | "unavailable" | "conflict";
  answers: Answers;
  files: FileInfo[];
  submittedAt: string;
  // Set while the applicant is still working on it: read-only, no review actions.
  draft?: "Draft" | "Signing";
  signed: { role: string; at: string | null }[];
  review: Review;
  action: (form: FormData) => void | Promise<void>;
  children?: ReactNode;
};

const day = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-CA", {
        month: "short",
        day: "numeric",
        timeZone: "America/Toronto",
      })
    : "";

// One application as a numbered dossier; each staff note sits in the margin beside its passage.
export function ReviewSheet(p: Props) {
  const [notes, setNotes] = useState<ReviewNote[]>(p.review.notes);
  const editing = p.access === "mine" && p.stage === "under_review";
  const hidden = p.access === "conflict";
  const steps = stepsOf(sections(p.stream, p.answers, true));
  const order = steps.flatMap((s) => s.sections.flatMap((g) => g.fields.map((f) => f.id)));
  const numbered = order.filter((id) => notes.some((n) => n.field === id));
  const slots = documents(p.stream, p.answers);
  const needed = p.stream === "mobility" ? 1 : 3;
  const signedCount = p.signed.filter((s) => s.at).length;
  const setNote = (field: string, text: string | null) =>
    setNotes((all) =>
      text === null
        ? all.filter((n) => n.field !== field)
        : all.some((n) => n.field === field)
          ? all.map((n) => (n.field === field ? { field, text } : n))
          : [...all, { field, text }],
    );

  return (
    <div className="space-y-4">
      <header className="bg-brand-600 bg-linear-to-r from-black/25 to-transparent px-5 py-4 text-white">
        <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-white/70">
          {p.draft ? "In progress · " + p.draft : "Review · " + queueStages[p.stage]}
        </p>
        <h1 className="flex flex-wrap items-center gap-2 text-xl font-bold">
          {p.answers.name}
          {p.review.test && (
            <span className="bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-950">
              Test
            </span>
          )}
        </h1>
        <p className="text-sm text-white/80">
          {titles[p.stream]} · {p.cycle} · {p.answers.home || p.answers.site}
        </p>
      </header>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-0">
        <article className="min-w-0 space-y-5 [overflow-wrap:anywhere] lg:pr-6">
          {steps.map((s, i) => (
            <section key={s.title}>
              <h2 className="mb-1 border-t border-line-strong bg-linear-to-r from-elevated to-transparent px-2 py-1.5 text-sm font-bold">
                <span className="mr-2 font-mono text-muted">§{i + 1}</span>
                {s.title}
              </h2>
              {s.sections.flatMap((g) =>
                g.fields
                  .filter((f) => p.answers[f.id])
                  .map((f) => {
                    const value = p.answers[f.id];
                    const note = hidden ? undefined : notes.find((n) => n.field === f.id);
                    const n = numbered.indexOf(f.id) + 1;
                    const long = f.type === "textarea" || f.type === "url";
                    return (
                      <div key={f.id} className="group grid lg:grid-cols-[minmax(0,1fr)_13rem]">
                        <div
                          className={
                            "px-2 py-1.5 lg:mr-5 " +
                            (note ? "bg-linear-to-r from-amber-50 to-transparent" : "") +
                            (long
                              ? ""
                              : " sm:grid sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-start sm:gap-3")
                          }
                        >
                          <p className="flex items-center gap-2 text-xs text-muted">
                            {note && (
                              <span className="grid size-4 shrink-0 place-items-center bg-amber-400 text-[10px] font-bold text-white">
                                {n}
                              </span>
                            )}
                            {f.label}
                            {f.words && (
                              <span className="ml-auto shrink-0 tabular-nums">
                                {wordsIn(value)} / {f.words} words
                              </span>
                            )}
                          </p>
                          {f.type === "url" ? (
                            <>
                              <ListingValue value={value} />
                              <ListingQuote
                                file={p.files.find((file) => file.slot === listingSlot)}
                                id={p.sample ? undefined : p.id}
                              />
                            </>
                          ) : (
                            <p className="whitespace-pre-line text-sm">
                              {f.type === "check" && value === "yes" ? "Confirmed" : value}
                            </p>
                          )}
                        </div>
                        <div className="pb-1.5 pl-2 lg:border-l lg:border-line-strong lg:pl-4 lg:pt-1.5">
                          {note ? (
                            <div className="relative bg-linear-to-r from-amber-50 to-transparent px-2 py-1.5 text-sm lg:before:absolute lg:before:right-full lg:before:top-3 lg:before:w-9 lg:before:border-t lg:before:border-dashed lg:before:border-amber-400">
                              <p className="mb-1 flex items-center gap-2 text-[10px] font-bold text-amber-800">
                                <span className="grid size-4 place-items-center bg-amber-400 text-white">
                                  {n}
                                </span>
                                Note
                                {editing && (
                                  <button
                                    type="button"
                                    aria-label={"Delete note " + n}
                                    className="ml-auto text-amber-800 hover:text-rose-700"
                                    onClick={() => setNote(f.id, null)}
                                  >
                                    <X size={13} />
                                  </button>
                                )}
                              </p>
                              {editing ? (
                                <Textarea
                                  aria-label={"Note " + n + " on " + f.label}
                                  className="w-full resize-none [field-sizing:content] min-h-[2lh]"
                                  maxLength={1000}
                                  autoFocus={!note.text}
                                  value={note.text}
                                  onChange={(e) => setNote(f.id, e.target.value)}
                                />
                              ) : (
                                <p className="whitespace-pre-line">{note.text}</p>
                              )}
                            </div>
                          ) : (
                            editing && (
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] text-subtle opacity-0 group-hover:opacity-100 hover:bg-elevated hover:text-fg focus:opacity-100"
                                onClick={() => setNote(f.id, "")}
                              >
                                <Plus size={12} /> Note
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  }),
              )}
            </section>
          ))}
          {p.children}
        </article>
        <aside className="divide-y divide-line border-t border-line-strong lg:sticky lg:top-4 lg:border-l lg:border-t-0 lg:pl-5 [&>*]:py-4 lg:[&>*:first-child]:pt-0">
          <Funding stream={p.stream} answers={p.answers} />
          <section className="space-y-2 text-xs">
            <h3>
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">File</span>
            </h3>
            <dl className="space-y-1.5">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">{p.draft ? "Last changed" : "Submitted"}</dt>
                <dd>{day(p.submittedAt)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Signatures</dt>
                <dd className={signedCount >= needed ? "text-emerald-700" : ""}>
                  {signedCount} / {needed}
                </dd>
              </div>
              {p.signed.map((s) => (
                <div key={s.role} className="flex justify-between gap-2 pl-3 text-subtle">
                  <dt>{s.role}</dt>
                  <dd>{s.at ? <>✓ {day(s.at)}</> : "Waiting"}</dd>
                </div>
              ))}
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Conflict of interest</dt>
                <dd className={hidden ? "font-semibold text-rose-700" : "text-emerald-700"}>
                  {hidden ? "You can't review" : "Clear"}
                </dd>
              </div>
              {!p.draft && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-muted">Test application</dt>
                  <dd>
                    <form action={p.action} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={p.id} />
                      <span className={p.review.test ? "font-semibold text-amber-700" : ""}>
                        {p.review.test ? "Yes" : "No"}
                      </span>
                      <button
                        name="action"
                        value={p.review.test ? "real" : "test"}
                        className="text-brand-700 underline underline-offset-2 hover:text-brand-900"
                      >
                        {p.review.test ? "Mark as real" : "Mark as test"}
                      </button>
                    </form>
                  </dd>
                </div>
              )}
              {!hidden && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Notes</dt>
                  <dd>{notes.length}</dd>
                </div>
              )}
            </dl>
            {slots.length > 0 && (
              <ul className="space-y-1 border-t border-line pt-2">
                {slots.map(({ slot, label }) => {
                  const name = p.files.find((f) => f.slot === slot)?.name;
                  return (
                    <li key={slot} className="flex items-center gap-2">
                      {name && !p.sample ? (
                        <a
                          className="min-w-0 flex-1 text-brand-700 hover:underline"
                          href={"/api/experience-applications/files/" + p.id + "/" + slot}
                        >
                          <Download size={12} className="mr-1 inline" />
                          {label}
                        </a>
                      ) : (
                        <span className="min-w-0 flex-1">{label}</span>
                      )}
                      <span
                        className={
                          "px-1.5 text-[10px] font-bold " +
                          (name ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800")
                        }
                      >
                        {name ? "PDF" : "Missing"}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <section className="space-y-3">
            {p.draft ? (
              <p className="text-sm">Not submitted yet. Review opens once the applicant submits.</p>
            ) : hidden ? (
              <p className="text-sm">
                You can&apos;t review this application: you are the applicant or one of its supervisors.
              </p>
            ) : p.stage === "reviewed" ? (
              <>
                <h3 className="flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <Check size={14} /> Assessment complete
                </h3>
                <p className="whitespace-pre-line text-sm [overflow-wrap:anywhere]">{p.review.assessment}</p>
              </>
            ) : p.access === "available" ? (
              <form action={p.action}>
                <input type="hidden" name="id" value={p.id} />
                <p className="mb-3 text-sm text-muted">Nobody is reviewing this yet.</p>
                <Button name="action" value="claim" className="w-full">
                  Claim review
                </Button>
              </form>
            ) : p.access === "unavailable" ? (
              <p className="text-sm">Another staff member is reviewing this application.</p>
            ) : (
              <form action={p.action} className="space-y-3">
                <input type="hidden" name="id" value={p.id} />
                <input
                  type="hidden"
                  name="notes"
                  value={JSON.stringify(notes.filter((n) => n.text.trim()))}
                />
                <label
                  htmlFor="note"
                  className="block text-[10px] font-bold uppercase tracking-[0.22em] text-muted"
                >
                  Assessment
                </label>
                <Textarea
                  name="note"
                  id="note"
                  required
                  maxLength={4000}
                  className="w-full resize-none [field-sizing:content] min-h-[5lh]"
                  defaultValue={p.review.assessment}
                />
                <Button name="action" value="complete" className="w-full">
                  Finish review
                </Button>
                <div className="flex gap-2">
                  <Button
                    name="action"
                    value="save"
                    variant="outline"
                    size="sm"
                    formNoValidate
                    className="flex-1"
                  >
                    Save notes
                  </Button>
                  <Button
                    name="action"
                    value="release"
                    variant="ghost"
                    size="sm"
                    formNoValidate
                    className="flex-1"
                  >
                    Release
                  </Button>
                </div>
              </form>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
