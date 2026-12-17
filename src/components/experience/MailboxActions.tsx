"use client";

import { useState } from "react";
import { Check, Mail, Pencil, Send } from "lucide-react";
import { emailIssue } from "@/lib/experience/validation";
import { Field, Input } from "@/components/ui/Field";
import { Button } from "@/components/ui/Button";
import type { Stream } from "@/lib/experience/applications";
import type { signingView } from "@/lib/experience/signing";

type Details = Omit<Awaited<ReturnType<typeof signingView>>, "placement" | "full">;
export function MailboxActions({ stream, details }: { stream: Stream; details?: Details }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState(false);
  const [editing, setEditing] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [issue, setIssue] = useState("");
  async function act(kind: string, fields: Record<string, unknown> = {}) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/experience-applications/access", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-BHN-Application": "v7" },
        body: JSON.stringify({
          kind,
          stream,
          digest: details?.digest,
          revision: details?.revision,
          ...fields,
        }),
      });
      const result = await res.json();
      if (!res.ok) {
        setMessage(result.error || "Could not complete this step.");
        return;
      }
      if (kind === "sign" && details?.role !== "applicant") {
        setCompleted(true);
        return;
      }
      if (kind === "code") setSent(true);
      if (kind === "invite" && result.reload) {
        setMessage("Private link sent.");
        return;
      }
      if (result.reload) {
        location.reload();
        return;
      }
      setMessage(result.message);
    } catch {
      setMessage("Could not confirm the result. Refresh before retrying.");
    } finally {
      setBusy(false);
    }
  }
  if (completed)
    return (
      <p role="status" className="font-semibold">
        Countersignature recorded. You can close this page.
      </p>
    );
  const notice = (
    <p role="status" className="text-sm font-medium">
      {message}
    </p>
  );
  if (!details)
    return (
      <form
        className="max-w-md space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const problem = emailIssue(String(data.get("email") ?? ""));
          setIssue(problem);
          if (problem) {
            e.currentTarget.querySelector<HTMLInputElement>("[name=email]")?.focus();
            return;
          }
          act("start", { name: data.get("name"), email: data.get("email") });
        }}
      >
        <h2 className="text-lg font-semibold">Start or resume an application</h2>
        <Field label="Full name" required>
          <Input name="name" autoComplete="name" required maxLength={200} />
        </Field>
        <Field label="Email" required error={issue && <span id="email-issue" role="alert">{issue}</span>}>
          <Input aria-invalid={!!issue} aria-describedby={issue ? "email-issue" : undefined}
            onBlur={e=>setIssue(emailIssue(e.currentTarget.value))}
            onInvalid={e=>setIssue(emailIssue(e.currentTarget.value))}
            onChange={e=>{if(issue) setIssue(emailIssue(e.currentTarget.value))}} type="email" name="email" autoComplete="email" required maxLength={254} />
        </Field>
        <Button loading={busy}>
          <Mail size={16} /> Email my private link
        </Button>
        {notice}
      </form>
    );
  const owner = details.role === "applicant";
  return (
    <section className="mt-8 space-y-4 border-t border-line pt-5 [overflow-wrap:anywhere]">
      <h2 className="text-xl font-bold">
        {owner ? "Electronic signatures" : "Countersign as " + details.role + " supervisor"}
      </h2>
      <p className="text-sm text-muted">
        Revision {details.revision} · Reference {details.digest.slice(0, 12)}
      </p>
      {details.status.map((p) => (
        <div className="flex flex-wrap items-center gap-2 text-sm" key={p.role}>
          <span className="font-semibold capitalize">{p.role}</span>
          <span>{p.email}</span>
          <span className="ml-auto">{p.signed ? "Signed" : "Pending"}</span>
          {details.signed && details.intact && !p.signed && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => act("invite", { role: p.role })}
            >
              <Mail size={14} /> Resend link
            </Button>
          )}
        </div>
      ))}
      {!details.intact ? (
        <p>This version changed. Return to editing and gather fresh signatures.</p>
      ) : !details.signed ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            act("sign", {
              code: data.get("code"),
              intent: data.get("intent") === "yes",
              printed: data.get("printed"),
            });
          }}
        >
          <p className="whitespace-pre-line text-sm">{details.declaration}</p>
          <p className="text-sm">Signing as {details.email}</p>
          <Button type="button" variant="outline" disabled={busy} onClick={() => act("code")}>
            <Mail size={16} /> {sent ? "Resend code" : "Email signing code"}
          </Button>
          {sent && (
            <>
              <Field label="Full name of signer" required>
                <Input name="printed" required maxLength={200} defaultValue={details.name} />
              </Field>
              <Field label="Eight-digit code" required hint="Expires in ten minutes.">
                <Input
                  name="code"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{8}"
                  autoComplete="one-time-code"
                  maxLength={8}
                />
              </Field>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" name="intent" value="yes" required />I accept the declaration above and
                intend to sign revision {details.revision} electronically.
              </label>
              <Button loading={busy}>
                <Check size={16} /> Sign revision {details.revision}
              </Button>
            </>
          )}
        </form>
      ) : details.allSigned ? (
        <Button disabled={busy} onClick={() => act("submit")}>
          <Send size={16} /> Submit signed application
        </Button>
      ) : (
        <p>Waiting for both supervisors. Refresh to check their signatures before submitting.</p>
      )}
      {owner && (
        <div>
          {editing && (
            <p className="mb-2 text-sm">Editing invalidates all current signatures and supervisor links.</p>
          )}
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => (editing ? act("edit") : setEditing(true))}
          >
            <Pencil size={14} />
            {editing ? "Invalidate signatures and edit" : "Edit application"}
          </Button>
          {editing && (
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          )}
        </div>
      )}
      {notice}
    </section>
  );
}
