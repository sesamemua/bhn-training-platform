"use client";

import { calendarBounds } from "@/lib/calendar-input";
import { useState } from "react";
import { Check, Download, Save, Trash2 } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import {
  documents,
  sections,
  internationalHold,
  requiresAttestation,
  otherSecurityHold,
  holdText,
  wordsIn,
  type Stream,
  type FileInfo,
  type Answers,
} from "@/lib/experience/applications";
import { errorsFor, nights } from "@/lib/experience/validation";
import { Funding } from "./ApplicationSummary";
import { Attestation } from "./Attestation";

type Props = {
  stream: Stream;
  cycle: string;
  expansion: boolean;
  revision: number;
  initial: Answers;
  files: FileInfo[];
  protectedScope?: string;
  hasAttestation?: boolean;
  onTestSave?: (
    answers: Answers,
    prepare: boolean,
    revision: number,
    files: FileInfo[],
    attested: boolean,
  ) => void;
};

export function ExperienceForm({
  stream,
  cycle,
  expansion,
  initial,
  revision,
  files,
  onTestSave,
  protectedScope = "",
  hasAttestation = false,
}: Props) {
  const [attested, setAttested] = useState(hasAttestation);
  const [dirty, setDirty] = useState(false);
  const [answers, setAnswers] = useState(initial);
  const [record, setRecord] = useState({ revision, files });
  const [uploads, setUploads] = useState<Record<string, File>>({});
  const [remove, setRemove] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const groups = sections(stream, answers, expansion);
  const slots = documents(stream, answers);
  const hold = internationalHold(stream, answers, attested);
  const stored = record.files.filter((f) => !remove.includes(f.slot));
  const attached = [...stored.map((f) => f.slot), ...Object.keys(uploads)];
  const errors = checking ? errorsFor(stream, answers, attached, expansion, attested) : {};
  const errorKeys = Object.keys(errors);

  function change(id: string, value: string) {
    setDirty(true);
    setAttested(false);
    setAnswers({ ...answers, [id]: value });
    if (internationalHold(stream, { ...answers, [id]: value })) setUploads({});
    setMessage("Unsaved changes");
    setConfirming(false);
  }

  async function send(action: "save" | "prepare") {
    if (busy) return;
    if (action === "prepare") {
      setChecking(true);
      const invalid = Object.keys(errorsFor(stream, answers, attached, expansion, attested));
      if (invalid.length || !confirming) {
        setConfirming(!invalid.length);
        requestAnimationFrame(() => document.getElementById(invalid[0] || "confirm")?.focus());
        return;
      }
    }
    const form = new FormData();
    const visible = Object.fromEntries(
      groups.flatMap((g) => g.fields.map((f) => [f.id, answers[f.id] ?? ""])),
    );
    if (onTestSave) {
      const next = {
        revision: record.revision + 1,
        files: stored.filter((f) => slots.some((d) => d.slot === f.slot)),
      };
      setRecord(next);
      setRemove([]);
      setMessage("Test draft saved");
      setDirty(false);
      onTestSave(visible, action === "prepare", next.revision, next.files, attested);
      return;
    }
    form.set(
      "metadata",
      JSON.stringify({ cycle, revision: record.revision, answers: visible, action, remove }),
    );
    if (!hold) for (const { slot } of slots) if (uploads[slot]) form.set(slot, uploads[slot]);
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
        setMessage(result?.error || "Not saved. Check your connection and sign-in, then try again.");
        return;
      }
      if (action === "prepare") {
        window.location.reload();
        return;
      }
      setRecord({ revision: result.revision, files: result.files });
      setDirty(false);
      setAttested(result.attested === true);
      setAnswers(visible);
      setUploads({});
      setRemove([]);
      setMessage("Draft saved");
    } catch {
      setMessage("Could not confirm the save. Check your connection before retrying.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={(event) => event.preventDefault()} className="pb-8">
      <p className="text-sm text-muted">
        {stream === "short-term"
          ? "Up to one month at another institution. Travel and accommodation are included here, not in a separate application."
          : stream === "long-term"
            ? "Four or six months at another institution. Include a Mobility request here if needed."
            : "For an EXPERIENCE internship. For Knowledge Exchange, request travel and accommodation directly in your exchange application."}
      </p>
      <div className="sticky top-0 z-10 mt-5 flex flex-wrap items-center justify-between gap-2 border-y border-line bg-card p-3">
        <span className="text-sm font-medium" role="status">
          {message || (record.revision ? "Saved draft" : "New application")}
        </span>
        <Button type="button" variant="outline" loading={busy} onClick={() => send("save")}>
          <Save size={16} /> Save draft
        </Button>
      </div>
      <fieldset disabled={busy} className="min-w-0">
        {groups.map(({ title, fields }) => (
          <section className="border-b border-line py-6" key={title}>
            <h2 className="mb-4 text-lg font-semibold">{title}</h2>
            {title === "Proposed accommodation" && (
              <p className="mb-3 text-sm text-muted">
                Use reasonable, pre-approved accommodation. Travel and housing limits cannot be combined.
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              {fields.map((f) => {
                const value = answers[f.id] ?? "";
                const common = {
                  id: f.id,
                  disabled: busy || f.id === "email",
                  required: !f.optional,
                  "aria-invalid": !!errors[f.id],
                  "aria-describedby": errors[f.id] ? f.id + "-error" : undefined,
                  className: "scroll-mt-24",
                };
                const error = errors[f.id] && <span id={f.id + "-error"}>{errors[f.id]}</span>;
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
                    className={f.type === "textarea" ? "sm:col-span-2" : "min-w-0"}
                    hint={
                      <>
                        {f.hint}{" "}
                        {f.words && (
                          <span>
                            {wordsIn(value)} / {f.words} words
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
                        rows={f.words && f.words > 100 ? 6 : 3}
                        value={value}
                        onChange={(e) => change(f.id, e.target.value)}
                      />
                    ) : (
                      <Input
                        {...common}
                        type={f.type === "money" ? "number" : f.type} {...calendarBounds(f.type)}
                        step={f.type === "money" ? "0.01" : undefined}
                        value={value}
                        onChange={(e) => change(f.id, e.target.value)}
                      />
                    )}
                  </Field>
                );
              })}
            </div>
            {title === "Stay details" && nights(answers) > 0 && (
              <p className="mt-3 text-sm">{nights(answers)} nights requested</p>
            )}
          </section>
        ))}
        <div className="mt-5">
          <Funding stream={stream} answers={answers} />
        </div>
        {requiresAttestation(stream, answers) && (
          <Attestation
            key={record.revision}
            stream={stream}
            revision={record.revision}
            dirty={dirty}
            sample={!!onTestSave}
            scope={protectedScope}
            received={attested}
            setBusy={setBusy}
            onUploaded={(next) => {
              setRecord({ ...record, revision: next });
              setAttested(true);
              setConfirming(false);
              setMessage(onTestSave ? "Sample attestation attached" : "Signed PDF received");
              onTestSave?.(answers, false, next, record.files, true);
            }}
          />
        )}
        {slots.length > 0 && (
          <section className="space-y-4 py-6">
            <h2 className="text-lg font-semibold">Supporting documents</h2>
            {hold ? (
              <p role="alert" className="font-medium">
                {otherSecurityHold(stream, answers)
                  ? "Submission is on hold. Confirm the research security requirements with BioHubNet. Risk assessments and mitigation plans cannot be uploaded here or emailed."
                  : holdText}
              </p>
            ) : (
              <>
                <p className="text-sm text-muted">
                  {onTestSave
                    ? "Sample documents only. Uploads are disabled."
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
                      {onTestSave ? (
                        !file && (
                          <Button
                            id={d.slot}
                            size="sm"
                            type="button"
                            variant="outline"
                            onClick={() => {
                              setRecord({
                                ...record,
                                files: [
                                  ...record.files.filter((f) => f.slot !== d.slot),
                                  { slot: d.slot, name: "Sample-" + d.slot + ".pdf" },
                                ],
                              });
                              setRemove(remove.filter((slot) => slot !== d.slot));
                              setConfirming(false);
                              setMessage("Unsaved changes");
                            }}
                          >
                            Attach sample PDF
                          </Button>
                        )
                      ) : (
                        <input
                          key={record.revision + ":" + String(!!file)}
                          id={d.slot}
                          className="w-full scroll-mt-24 text-sm file:mr-3 file:rounded-md file:bg-brand-50 file:px-3 file:py-2 file:text-brand-800"
                          type="file"
                          accept="application/pdf"
                          onChange={(e) => {
                            const selected = e.target.files?.[0];
                            if (!selected) return;
                            setUploads({ ...uploads, [d.slot]: selected });
                            setConfirming(false);
                            setMessage("Unsaved changes");
                          }}
                        />
                      )}
                      {errors[d.slot] && <p className="text-sm text-rose-600">{errors[d.slot]}</p>}
                    </div>
                  );
                })}
              </>
            )}
          </section>
        )}
        <p className="my-4 text-sm">
          {onTestSave
            ? "Test signatures are simulated. No emails will be sent."
            : "You will receive a one-time code to sign. "}
          {!onTestSave &&
            stream !== "mobility" &&
            "Use a separate work email for each supervisor. They will receive individual links after you sign."}
        </p>
        {errorKeys.length > 0 && (
          <p role="alert" className="mb-3 text-sm text-rose-600">
            {errorKeys.length} fields need attention.{" "}
            <a href={"#" + errorKeys[0]} className="underline">
              First issue
            </a>
          </p>
        )}
        {confirming && (
          <p className="mb-3 text-sm">
            Review a fixed copy before signing. This does not submit the application.
          </p>
        )}
        <Button type="button" id="confirm" disabled={hold} onClick={() => send("prepare")}>
          <Check size={16} />
          {confirming ? "Review and sign" : "Check application"}
        </Button>
      </fieldset>
    </form>
  );
}
