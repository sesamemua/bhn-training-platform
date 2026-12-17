"use client";

import { calendarBounds } from "@/lib/calendar-input";
import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, Download, Save, Trash2 } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import {
  documents,
  sections,
  internationalHold,
  requiresAttestation,
  otherSecurityHold,
  stepsOf,
  wordsIn,
  type Question,
  type Stream,
  type FileInfo,
  type Answers,
} from "@/lib/experience/applications";
import { emailIssue, errorsFor, nights } from "@/lib/experience/validation";
import { Funding } from "./ApplicationSummary";
import { draftDeadline, draftNotice } from "@/lib/experience/draft-policy";
import { Attestation } from "./Attestation";
import { listingKey, listingSlot, maxListing, type Capture, type QuoteFile } from "@/lib/experience/listing";
import { ListingCapture } from "./ListingCapture";

type Props = {
  applicationId?: string;
  stream: Stream;
  cycle: string;
  expansion: boolean;
  revision: number;
  draftExpiresAt?: string;
  initial: Answers;
  files: FileInfo[];
  protectedScope?: string;
  hasAttestation?: boolean;
  initialTestPdf?: File | null;
  onTestSave?: (
    answers: Answers,
    prepare: boolean,
    revision: number,
    files: FileInfo[],
    attestation: File | null,
  ) => void;
};

export function ExperienceForm({
  applicationId,
  stream,
  cycle,
  expansion,
  initial,
  revision,
  draftExpiresAt,
  files,
  onTestSave,
  protectedScope = "",
  hasAttestation = false,
  initialTestPdf = null,
}: Props) {
  const [received, setAttested] = useState(hasAttestation);
  const [testPdf, setTestPdf] = useState(initialTestPdf);
  const attested = onTestSave ? !!testPdf : received;
  const [dirty, setDirty] = useState(false);
  const [answers, setAnswers] = useState(initial);
  const [record, setRecord] = useState({ revision, files });
  const [expires, setExpires] = useState(draftExpiresAt);
  const [uploads, setUploads] = useState<Record<string, File>>({});
  const [remove, setRemove] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [ownerId, setOwnerId] = useState(applicationId);
  const [capture, setCapture] = useState<Capture>();
  const [failed, setFailed] = useState(false);
  const [touched,setTouched] = useState<Record<string,boolean>>({});
  const [quotedAt, setQuotedAt] = useState<number>();
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const groups = sections(stream, answers, expansion);
  const slots = documents(stream, answers);
  const hold = internationalHold(stream, answers, attested);
  const stored = record.files.filter((f) => !remove.includes(f.slot));
  const quote = stored.find(file => file.slot === listingSlot);
  const attached = [...stored.map((f) => f.slot), ...Object.keys(uploads)];
  const errors = checking ? errorsFor(stream, answers, attached, expansion, attested) : {};
  const capturing = !!listingKey(answers) && !!groups.some(g=>g.fields.some(f=>f.id==="listing")) && !quote && !capture && !failed;
  const emailFields = groups.flatMap(g=>g.fields.filter(f=>f.type==="email"));
  for (const f of emailFields) {
    if (touched[f.id] && emailIssue(answers[f.id] ?? "")) errors[f.id] = emailIssue(answers[f.id] ?? "");
  }
  const errorKeys = Object.keys(errors);
  const needsAttestation = requiresAttestation(stream, answers);
  const steps = [
    ...stepsOf(groups),
    ...(slots.length || needsAttestation ? [{ title: "Documents", sections: [] }] : []),
    { title: "Review and sign", sections: [] },
  ];
  const [stepTitle, setStepTitle] = useState(steps[0].title);
  const at = Math.max(
    0,
    steps.findIndex((s) => s.title === stepTitle),
  );
  const filled = (f: Question) => !!f.optional || (f.type==="email" ? !emailIssue(answers[f.id]??"") : !!answers[f.id]?.trim());
  const idsOf = (step: (typeof steps)[number]) =>
    step.title === "Documents"
      ? slots.map((d) => d.slot)
      : step.sections.flatMap((g) => g.fields.map((f) => f.id));
  const isDone = (step: (typeof steps)[number]) =>
    step.title === "Documents"
      ? slots.every((d) => attached.includes(d.slot)) && (!needsAttestation || attested)
      : step.sections.length > 0 && step.sections.every((g) => g.fields.every(filled));
  const doneCount = steps.filter(isDone).length;

  function go(title: string, focusId = "step-title") {
    if (steps.findIndex(s=>s.title===title)>at) {
      const destination=steps.findIndex(s=>s.title===title);
      const invalid=emailFields.filter(f=>steps.slice(0,destination).some(s=>idsOf(s).includes(f.id)) && emailIssue(answers[f.id]??""));
      if(invalid.length){
        setTouched(t=>({...t,...Object.fromEntries(invalid.map(f=>[f.id,true]))}));
        setStepTitle(steps.find(s=>idsOf(s).includes(invalid[0].id))!.title);
        requestAnimationFrame(()=>document.getElementById(invalid[0].id)?.focus());
        return;
      }
    }
    setStepTitle(title);
    requestAnimationFrame(() => document.getElementById(focusId)?.focus());
  }

  function change(id: string, value: string) {
    if (["listing", "estimate", "housing", "mobility"].includes(id) && answers[id] !== value) {
      setQuotedAt(new Date().getTime());
      if (id !== "estimate") {setCapture(undefined);setFailed(false);}
      if (quote) setRemove(previous => [...new Set([...previous, listingSlot])]);
    }
    setDirty(true);
    const updated = { ...answers, [id]: value };
    if (!requiresAttestation(stream, updated)) setTestPdf(null);
    setAttested(false);
    setAnswers(updated);
    if (!onTestSave && internationalHold(stream, updated)) setUploads({});
    setMessage("Unsaved changes");
    setConfirming(false);
  }

  async function send(action: "save" | "prepare", beforeUpload = false): Promise<number | undefined> {
    if (busy || capturing) {
      if(capturing) setMessage("Finishing the listing capture. Please wait.");
      return;
    }
    if (action === "prepare") {
      setChecking(true);
      const invalid = Object.keys(errorsFor(stream, answers, attached, expansion, attested));
      if (invalid.length || !confirming) {
        setConfirming(!invalid.length);
        if (invalid.length)
          go(steps.find((step) => idsOf(step).includes(invalid[0]))?.title ?? "Documents", invalid[0]);
        else go("Review and sign", "confirm");
        return;
      }
    }
    const form = new FormData();
    const visible = Object.fromEntries(
      groups.flatMap((g) => g.fields.map((f) => [f.id, answers[f.id] ?? ""])),
    );
    if ((visible.listing?.length ?? 0) > maxListing) {
      setChecking(true);
      setMessage("Use the listing's Share link (maximum 12,000 characters).");
      go("Travel and accommodation", "listing");
      return;
    }
    const hasQuote = !!listingKey(visible);
    if (onTestSave) {
      let snapshot: QuoteFile | undefined = quote;
      if (hasQuote && (capture || !quote)) {
        setBusy(true);
        try {
          const { quotePdf } = await import("@/lib/experience/listing-pdf");
          const pdf = await quotePdf(stream, visible, capture, undefined, quotedAt);
          snapshot = { slot: listingSlot, name: pdf.name, preview: new File([pdf.content], pdf.name, {type:"application/pdf"}) };
        } catch {
          setMessage("Could not save the price snapshot. Try again.");
          return;
        } finally {
          setBusy(false);
        }
      }
      const next = {
        revision: record.revision + 1,
        files: stored.filter((f) => slots.some((d) => d.slot === f.slot)),
      };
      if (hasQuote && snapshot) next.files.push(snapshot);
      setCapture(undefined);
      setQuotedAt(undefined);
      setRecord(next);
      setRemove([]);
      setMessage("Test draft saved");
      setDirty(false);
      onTestSave(visible, action === "prepare", next.revision, next.files, testPdf);
      return;
    }
    form.set(
      "metadata",
      JSON.stringify({
        cycle,
        revision: record.revision,
        answers: visible,
        action,
        remove: [...new Set(remove)],
        quotedAt: hasQuote ? quotedAt : undefined,
        capture: hasQuote && capture && !hold ? { source: capture.source, at: capture.at, signature:capture.signature } : undefined,
      }),
    );
    if (!hold) for (const { slot } of slots) if (uploads[slot]) form.set(slot, uploads[slot]);
    if (hasQuote && capture && !hold) form.set(listingSlot, capture.jpeg, "listing.jpg");
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/experience-applications/" + stream, {
        method: "POST",
        body: form,
        headers: { "x-bhn-application": "v7" },
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.id) {
        setMessage(result?.error || "Not saved. Check your connection or request a fresh private link.");
        return;
      }
      if (action === "prepare") {
        window.location.reload();
        return;
      }
      setRecord({ revision: result.revision, files: result.files });
      setOwnerId(result.id);
      if (!hold) setCapture(undefined);
      setQuotedAt(undefined);
      setExpires(result.draftExpiresAt ?? undefined);
      setDirty(false);
      setAttested(result.attested === true);
      setAnswers(visible);
      setUploads({});
      setRemove([]);
      setMessage(hold && capture ? "Draft saved. The listing image will be included once security requirements are met." : "Draft saved");
      return result.revision;
    } catch {
      setMessage("Could not confirm the save. Check your connection before retrying.");
    } finally {
      if (!beforeUpload) setBusy(false);
    }
  }

  const meter = (value: string, words: number) => {
    const used = wordsIn(value);
    return (
      <span className="mt-1 block h-0.5 overflow-hidden bg-elevated" aria-hidden>
        <span
          className={
            "block h-full " +
            (used > words ? "bg-rose-500" : used > words * 0.9 ? "bg-amber-400" : "bg-brand-500")
          }
          style={{ width: Math.min(100, (used / words) * 100) + "%" }}
        />
      </span>
    );
  };
  const step = steps[at];
  const next = steps[at + 1];
  const prev = steps[at - 1];
  const signers =
    stream === "mobility"
      ? [["You", answers.email]]
      : [
          ["You", answers.email],
          ["Home supervisor", answers.homeEmail],
          ["Host supervisor", answers.hostEmail],
        ];

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()} className="pb-8">
      {!onTestSave && (expires || record.revision === 0) && (
        <p className="mb-3 text-sm font-medium" aria-live="polite">
          {expires ? draftDeadline(expires) : draftNotice}
        </p>
      )}
      <p className="text-sm text-muted">
        {stream === "short-term"
          ? "Up to one month at another institution. Travel and accommodation are included here, not in a separate application."
          : stream === "long-term"
            ? "Four or six months at another institution. Include a Mobility request here if needed."
            : "For an EXPERIENCE internship. For Knowledge Exchange, request travel and accommodation directly in your exchange application."}
      </p>
      <div className="sticky top-0 z-10 mt-5 flex flex-wrap items-center justify-between gap-2 border-y border-line-strong bg-bg bg-linear-to-r from-brand-50 to-transparent px-3 py-2">
        <span className="text-sm font-medium" role="status">
          {message || (record.revision ? "Saved draft" : "New application")}
        </span>
        <Button type="button" variant="outline" loading={busy} disabled={capturing} onClick={() => send("save")}>
          <Save size={16} /> Save draft
        </Button>
      </div>
      <div className="mt-5 grid lg:grid-cols-[13rem_minmax(0,1fr)_16rem] lg:items-start">
        <nav
          aria-label="Application steps"
          className="border-b border-line-strong pb-4 lg:sticky lg:top-20 lg:border-b-0 lg:pr-4"
        >
          <p className="mb-2 flex items-center justify-between text-xs text-muted">
            <span>Steps</span>
            <span className="tabular-nums">
              {doneCount} of {steps.length - 1} done
            </span>
          </p>
          <span className="mb-3 block h-0.5 overflow-hidden bg-elevated" aria-hidden>
            <span
              className="block h-full bg-brand-600"
              style={{ width: (doneCount / (steps.length - 1)) * 100 + "%" }}
            />
          </span>
          <Select className="lg:hidden" aria-label="Application step" value={step.title}
            onChange={e=>go(e.target.value)}>
            {steps.map((s,i)=><option key={s.title} value={s.title}>{i+1}. {s.title}{isDone(s)?" (done)":""}</option>)}
          </Select>
          <ol className="hidden gap-1 lg:flex lg:flex-col">
            {steps.map((s, i) => {
              const done = isDone(s);
              const issues = idsOf(s).filter((id) => errors[id]).length;
              return (
                <li key={s.title}>
                  <button
                    type="button"
                    aria-current={i === at ? "step" : undefined}
                    onClick={() => go(s.title)}
                    className={
                      "flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs " +
                      (i === at
                        ? "bg-linear-to-r from-brand-50 to-transparent font-semibold text-brand-800"
                        : "hover:bg-linear-to-r hover:from-elevated hover:to-transparent")
                    }
                  >
                    <span
                      className={
                        "w-5 shrink-0 font-mono text-[10px] font-bold tabular-nums " +
                        (done ? "text-brand-600" : "text-muted")
                      }
                    >
                      {done ? <Check size={13} aria-label="Done" /> : String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1">{s.title}</span>
                    {issues > 0 && (
                      <span className="bg-rose-50 px-1.5 text-[10px] font-bold text-rose-800">{issues}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
        <fieldset disabled={busy} className="min-w-0 py-4 lg:border-x lg:border-line-strong lg:px-6 lg:py-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
            Step {String(at + 1).padStart(2, "0")} / {String(steps.length).padStart(2, "0")}
          </p>
          <h2 id="step-title" tabIndex={-1} className="scroll-mt-24 text-xl font-bold outline-none">
            {step.title}
          </h2>
          <span className="mb-5 mt-2 block h-px bg-linear-to-r from-brand-600 to-transparent" aria-hidden />
          {steps.map((s, i) => (
            <div key={s.title} hidden={i !== at} className="space-y-6">
              {s.sections.map(({ title, fields }) => (
                <section key={title}>
                  {title !== s.title && (
                    <h3 className="mb-3 border-t border-line bg-linear-to-r from-elevated to-transparent px-2 py-1.5 font-semibold">
                      {title}
                    </h3>
                  )}
                  {title === "Proposed accommodation" && (
                    <p className="mb-3 text-sm text-muted">
                      Use reasonable, pre-approved accommodation. Travel and housing limits cannot be
                      combined.
                    </p>
                  )}
                  <div className="grid gap-4 sm:grid-cols-2">
                    {fields.map((f) => {
                      const value = answers[f.id] ?? "";
                      const common = {
                        id: f.id,
                        disabled: busy || (!onTestSave && f.id === "email"),
                        required: !f.optional,
                        onBlur:f.type==="email"?()=>setTouched(t=>({...t,[f.id]:true})):undefined,
                        "aria-invalid": !!errors[f.id],
                        "aria-describedby": errors[f.id] ? f.id + "-error" : undefined,
                        className: "scroll-mt-24",
                      };
                      const error = errors[f.id] && <span role="alert" id={f.id + "-error"}>{errors[f.id]}</span>;
                      if (f.type === "check")
                        return (
                          <div key={f.id} className="sm:col-span-2">
                            <label className="flex items-start gap-3 text-sm">
                              <input
                                {...common}
                                className="mt-0.5 size-4 shrink-0 scroll-mt-24 accent-brand-600"
                                type="checkbox"
                                checked={value === "yes"}
                                onChange={(e) => change(f.id, e.target.checked ? "yes" : "")}
                              />
                              {f.label}
                            </label>
                            <p className="text-xs text-rose-600">{error}</p>
                          </div>
                        );
                      return (
                        <Field
                          key={f.id}
                          required={!f.optional}
                          label={f.label}
                          error={error}
                          className={f.type === "textarea" || f.type === "url" ? "min-w-0 sm:col-span-2" : "min-w-0"}
                          hint={
                            <>
                              {f.hint}{" "}
                              {f.words && (
                                <span>
                                  {wordsIn(value)} / {f.words} words
                                  {meter(value, f.words)}
                                </span>
                              )}
                            </>
                          }
                        >
                          {f.type === "select" ? (
                            <Select {...common} value={value} onChange={(e) => change(f.id, e.target.value)}>
                              <option value="">Select</option>
                              {f.options?.map((o) => (
                                <option key={o}>{o}</option>
                              ))}
                            </Select>
                          ) : f.type === "textarea" ? (
                            <Textarea
                              {...common}
                              className={
                                "scroll-mt-24 resize-none [field-sizing:content] " +
                                (f.words && f.words > 100 ? "min-h-[6lh]" : "min-h-[3lh]")
                              }
                              value={value}
                              onChange={(e) => change(f.id, e.target.value)}
                            />
                          ) : (
                            <Input
                              {...common}
                              type={f.type === "money" ? "number" : f.type}
                              {...calendarBounds(f.type)}
                              step={f.type === "money" ? "0.01" : undefined}
                              value={value}
                              onChange={(e) => change(f.id, e.target.value)}
                            />
                          )}
                        </Field>
                      );
                    })}
                  </div>
                  {title === "Proposed accommodation" && listingKey(answers) && (
                    <ListingCapture key={answers.listing} saved={quote} id={ownerId} capture={capture}
                      stream={stream} listing={answers.listing.trim()} test={!!onTestSave}
                      failed={failed} onCapture={setCapture} onFailure={setFailed}
                      retry={()=>{
                        if(quote)setRemove(prev=>[...new Set([...prev,listingSlot])]);
                        setFailed(false);setDirty(true);setConfirming(false);
                      }}/>
                  )}
                  {title === "Stay details" && nights(answers) > 0 && (
                    <p className="mt-3 text-sm">{nights(answers)} nights requested</p>
                  )}
                </section>
              ))}
            </div>
          ))}
          <div hidden={!["Placement","International placement","Documents","Review and sign"].includes(step.title)}>
            {needsAttestation && (
              <Attestation
                ensureDraft={() => send("save", true)}
                stream={stream}
                revision={record.revision}
                dirty={dirty}
                onTestFile={onTestSave ? file => {
                  setTestPdf(file);
                  setConfirming(false);
                  setMessage("Unsaved changes");
                } : undefined}
                scope={protectedScope}
                received={attested}
                setBusy={setBusy}
                onUploaded={(next) => {
                  setRecord(current => ({ ...current, revision: next }));
                  setAttested(true);
                  setConfirming(false);
                  setMessage("Signed PDF received");
                }}
              />
            )}
          </div>
          <div hidden={step.title !== "Documents"} className="space-y-6">
            {slots.length > 0 && (
              <section className="space-y-4">
                {otherSecurityHold(stream, answers) ? (
                  <p role="alert" className="font-medium">
                    Submission is on hold. Confirm the research security requirements with BioHubNet. Risk assessments and mitigation plans cannot be uploaded here or emailed.
                  </p>
                ) : hold ? null : (
                  <>
                    <p className="text-sm text-muted">
                      {onTestSave
                        ? "Supporting documents (PDF, up to 5 MB each)"
                        : "PDF only, up to 5 MB each. Do not include Protected B or research-security documents."}
                    </p>
                    {slots.map((d) => {
                      const file = uploads[d.slot] ?? stored.find((f) => f.slot === d.slot);
                      return (
                        <div key={d.slot} className="space-y-1">
                          <label htmlFor={d.slot} className="text-sm font-semibold">
                            {d.label}
                          </label>
                          <p className="text-sm text-muted">
                            {d.hint}{" "}
                            {d.source && (
                              <a
                                className="text-brand-700 underline"
                                href={d.source}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <Download size={14} className="inline" /> Official form
                              </a>
                            )}
                          </p>
                          {file && (
                            <div className="flex items-center gap-2 text-sm [overflow-wrap:anywhere]">
                              {file.name}
                              <Button
                                type="button"
                                variant="ghost"
                                aria-label={"Remove " + d.label}
                                onClick={() => {
                                  const next = { ...uploads };
                                  delete next[d.slot];
                                  setUploads(next);
                                  setRemove([...remove, d.slot]);
                                  setConfirming(false);
                                  setMessage("Unsaved changes");
                                }}
                              >
                                <Trash2 size={16} />
                              </Button>
                            </div>
                          )}
                          <input
                            key={record.revision + ":" + String(!!file)}
                            id={d.slot}
                            className="w-full scroll-mt-24 text-sm file:mr-3 file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-800"
                            type="file"
                            accept="application/pdf"
                            onChange={(e) => {
                              const selected = e.target.files?.[0];
                              if (!selected) return;
                              if (onTestSave) {
                                e.target.value = "";
                                if (!/\.pdf$/i.test(selected.name)||selected.size===0||selected.size>5*1024*1024||
                                   /attestation|\bstrac\b|risk[ _-]*assessment|mitigation[ _-]*plan/i.test(selected.name)) {
                                  setMessage("Choose an ordinary test PDF up to 5 MB.");
                                  return;
                                }
                                setRecord({...record,files:[...record.files.filter(f=>f.slot!==d.slot),{slot:d.slot,name:selected.name}]});
                                setRemove(remove.filter(slot=>slot!==d.slot));
                              } else {
                                setUploads({ ...uploads, [d.slot]: selected });
                              }
                              setConfirming(false);
                              setMessage("Unsaved changes");
                            }}
                          />
                          {errors[d.slot] && <p className="text-sm text-rose-600">{errors[d.slot]}</p>}
                        </div>
                      );
                    })}
                  </>
                )}
              </section>
            )}
          </div>
          <div hidden={step.title !== "Review and sign"} className="space-y-3">
            <p className="text-sm">
              {doneCount} of {steps.length - 1} steps complete.{" "}
              {onTestSave
                ? "Test signatures are simulated. No emails will be sent."
                : "You will receive a one-time code to sign. "}
              {!onTestSave &&
                stream !== "mobility" &&
                "Use a separate work email for each supervisor. They will receive individual links after you sign."}
            </p>
            {errorKeys.length > 0 && (
              <p role="alert" className="text-sm text-rose-600">
                {errorKeys.length} fields need attention.{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() =>
                    go(steps.find((s) => idsOf(s).includes(errorKeys[0]))?.title ?? "Documents", errorKeys[0])
                  }
                >
                  Go to the first issue
                </button>
              </p>
            )}
            {confirming && (
              <p className="text-sm">
                Review a fixed copy before signing. This does not submit the application.
              </p>
            )}
            <Button type="button" id="confirm" disabled={hold || capturing} onClick={() => send("prepare")}>
              <Check size={16} />
              {confirming ? "Review and sign" : "Check application"}
            </Button>
          </div>
          <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-line pt-4">
            {prev ? (
              <Button type="button" variant="ghost" onClick={() => go(prev.title)}>
                <ArrowLeft size={16} /> {prev.title}
              </Button>
            ) : (
              <span />
            )}
            {next && (
              <Button type="button" onClick={() => go(next.title)}>
                Continue to {next.title.toLowerCase()} <ArrowRight size={16} />
              </Button>
            )}
          </div>
        </fieldset>
        <aside className="divide-y divide-line border-t border-line-strong lg:border-t-0 lg:pl-5 [&>*]:py-4 lg:[&>*:first-child]:pt-0">
          <Funding stream={stream} answers={answers} />
          <section className="space-y-2">
            <h3>
              <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
                Who signs, in order
              </span>
            </h3>
            <ol className="space-y-1.5 text-sm">
              {signers.map(([role, email], i) => (
                <li key={role} className="flex items-center gap-2">
                  <span className="w-5 shrink-0 font-mono text-[10px] font-bold text-muted">{i + 1}</span>
                  <span className="min-w-0">
                    <span className="block text-xs font-medium">{role}</span>
                    <span className="block truncate text-[11px] text-subtle">
                      {email || "Email not added yet"}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </section>
          {slots.length > 0 && (
            <section className="space-y-2">
              <h3>
                <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-muted">
                  Documents
                </span>
              </h3>
              <ul className="space-y-1.5">
                {needsAttestation && (
                  <li>
                    <button type="button" onClick={() => go("Documents","protected-pdf")}
                      className="flex w-full items-center justify-between gap-2 text-left text-xs hover:underline">
                      Attestation
                      <span className={attested ? "font-semibold text-emerald-700" : "font-semibold text-brand-700"}>
                        {attested ? "PDF attached" : "Attach PDF"}
                      </span>
                    </button>
                  </li>
                )}
                {slots.map((d) => (
                  <li key={d.slot}>
                    <button
                      type="button"
                      onClick={() => go("Documents", d.slot)}
                      className="flex w-full items-center justify-between gap-2 text-left text-xs hover:underline"
                    >
                      <span className="min-w-0">{d.label}</span>
                      <span
                        className={
                          "shrink-0 px-1.5 py-0.5 text-[10px] font-bold " +
                          (attached.includes(d.slot)
                            ? "bg-emerald-50 text-emerald-800"
                            : "bg-slate-100 text-slate-700")
                        }
                      >
                        {attached.includes(d.slot) ? "Attached" : "Needed"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </form>
  );
}
