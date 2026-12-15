"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, FileUp, Loader2, Mail, Trash2 } from "lucide-react";
import type { VentureLiftFormData } from "@/lib/equip/types";
import { LiftForm } from "./LiftForm";
import { LIFT_STANDARD_ROLES, LIFT_FELLOW_NOTICE } from "@/lib/equip/lift-roles";

type State = {
  status: string;
  revision: string;
  fields?: VentureLiftFormData;
  email?: string;
  expiresAt?: string;
  feedback?: string;
  fileName?: string | null;
  receiptStatus?: "sent" | "text" | "failed";
};

async function request(input: object, token?: string): Promise<State> {
  const upload = input instanceof FormData;
  const response = await fetch("/api/public/venture-lift", {
    method: "POST", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
    headers: {
      ...(!upload && { "Content-Type": "application/json" }),
      ...(token && { Authorization: "Bearer " + token }),
    },
    body: upload ? input : JSON.stringify(input),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw Object.assign(new Error(data?.error || "Please try again."), { details: data?.details });
  return data;
}

const field = "mt-1 block w-full rounded-lg border border-line bg-card-solid px-3 py-2 text-base text-fg";

export function PublicLift() {
  const [app, setApp] = useState<State>();
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [deckError, setDeckError] = useState("");
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const token = useRef("");
  const revision = useRef("");
  const queue = useRef(Promise.resolve());

  useEffect(() => {
    const access = new URLSearchParams(location.hash.slice(1)).get("access");
    if (!access) return;
    history.replaceState(history.state, "", location.pathname);
    token.current = access;
    setBusy(true);
    request({ action: "open" }, access).then(result => {
      revision.current = result.revision;
      setApp(result);
    }).catch(e => setError(e.message)).finally(() => setBusy(false));
  }, []);

  // Serialize document and form writes; only use the revision returned by
  // the previous successful operation. A stale tab cannot overwrite a draft.
  function change(body: object, file?: File) {
    const next = queue.current.then(async () => {
      const upload = new FormData();
      if (file) {
        upload.set("file", file);
        upload.set("revision", revision.current);
      }
      const result = await request(file ? upload : { ...body, revision: revision.current }, token.current);
      revision.current = result.revision;
      if (result.status === "submitted") {
        token.current = "";
        setApp(result);
        window.scrollTo(0, 0);
      } else setApp(prev => prev && { ...prev, ...result });
    });
    queue.current = next.catch(() => {});
    return next;
  }

  async function attach(file?: File) {
    if (busy) return;
    if (file && (!file.size || file.size > 10 * 1024 * 1024 || !/\.pdf$/i.test(file.name))) {
      setDeckError("Choose a PDF up to 10 MB.");
      return;
    }
    setBusy(true);
    setDeckError("");
    try { await change({ action: file ? "upload" : "remove" }, file); }
    catch (e) { setDeckError((e as Error).message); }
    finally { setBusy(false); }
  }

  if (app?.fields && app.email) return (
    <div className="space-y-5">
      {app.feedback && <section className="bg-elevated p-4 whitespace-pre-line break-words"><h2 className="font-bold">Information requested</h2>{app.feedback}</section>}
      {app.expiresAt && <p className="text-sm text-muted">Draft expires {new Date(app.expiresAt).toLocaleString("en-CA", { timeZone: "America/Toronto" })} ET or at the deadline, whichever comes first. Request another link with the same email to resume.</p>}
      <LiftForm applicationId="" initial={app.fields} initialDocuments={[]}
        profile={{ email: app.email, name: "", organization: null, jobTitle: null }}
        publicScreen={{
          busy,
          save: fields => change({ action: "save", fields }),
          submit: (fields, consent) => change({ action: "submit", fields, consent }),
          attachment: (
            <section aria-labelledby="deck-title" aria-busy={busy}
              className={"rounded-lg border-2 border-dashed p-5 text-sm space-y-4 " +
                (dragging ? "border-brand-600 bg-brand-500/15" : "border-brand-500/60 bg-brand-500/5")}
              onDragOver={e => { e.preventDefault(); if (!busy) setDragging(true); }}
              onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false); }}
              onDrop={e => {
                e.preventDefault();
                setDragging(false);
                if (busy) return;
                if (e.dataTransfer.files.length !== 1) return setDeckError("Choose one PDF.");
                void attach(e.dataTransfer.files[0]);
              }}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 id="deck-title" className="font-bold text-base text-fg">Pitch deck <span className="font-normal text-sm text-muted">(optional)</span></h2>
                  <p id="deck-format" className="mt-1 text-muted">Drop one PDF here, up to 10 MB.</p>
                </div>
                <input ref={picker} hidden type="file" accept="application/pdf,.pdf" disabled={busy}
                  aria-label="Pitch deck PDF"
                  onChange={e => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void attach(file); }} />
                <button type="button" disabled={busy} onClick={() => picker.current?.click()}
                  aria-describedby="deck-format"
                  className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#53e2dd] hover:bg-[#93f1ef] px-5 py-3 font-bold text-[#052d39] ring-1 ring-inset ring-[#0e6870] cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg disabled:opacity-70">
                  {busy ? <Loader2 size={19} className="motion-safe:animate-spin" /> : <FileUp size={19} />}
                  {busy ? "Updating pitch deck..." : app.fileName ? "Replace pitch deck" : "Upload pitch deck"}
                </button>
              </div>
              {app.fileName && <div className="flex items-center gap-2 border-t border-line pt-3">
                <CheckCircle2 size={18} className="shrink-0 text-emerald-600" />
                <span role="status" className="min-w-0 break-all">Uploaded: {app.fileName}</span>
                <button className="ml-auto p-3 rounded-lg hover:bg-elevated" type="button" title="Remove pitch deck" aria-label="Remove pitch deck" disabled={busy} onClick={() => attach()}><Trash2 size={18}/></button>
              </div>}
              {deckError && <p role="alert" className="font-semibold text-fg">{deckError}</p>}
            </section>
          ),
        }} />
    </div>
  );
  if (app) return (
    <section role="status" className="space-y-3">
      <h2 className="text-xl font-bold">Pre-screening received</h2>
      {app.receiptStatus === "sent" && <p>We emailed a PDF copy of your application to your institutional address.</p>}
      {app.receiptStatus === "text" && <p>We emailed your answers, but could not attach the PDF. Contact EQUIP for a complete copy.</p>}
      {app.receiptStatus === "failed" && <p>Your submission is saved. We could not send your copy. Contact EQUIP instead of submitting again.</p>}
      <p>The EQUIP team will contact you about next steps. Full applications are by invitation only. This is not a funding decision.</p>
    </section>
  );
  if (sent) return <div role="status"><h2 className="text-xl font-bold">Check your institutional email</h2>
    <p className="mt-2">Your private link expires in 24 hours. Do not forward it. Use the same address to request another link.</p>
    <button type="button" className="mt-4 underline" onClick={() => setSent(false)}>Use a different email</button></div>;

  return (
    <div className="space-y-6 text-sm leading-relaxed">
      <p>VentureLift offers up to <strong>$25,000 CAD</strong> for commercialization activities. This is the first step. After pre-screening, BioHubNet may arrange a consultation. Full applications are by invitation only.</p>
      <section className="space-y-2">
        <h2 className="text-lg font-bold">Who can apply</h2>
        <p>{LIFT_STANDARD_ROLES} in STEM may apply if they are affiliated with an eligible institution and lead an early-stage company.</p>
        <p>{LIFT_FELLOW_NOTICE} All other requirements still apply.</p>
        <p>Your innovation must have a direct impact on human health and a biomanufacturing component. The form includes seven eligibility confirmations and an optional pitch deck.</p>
      </section>
      <form className="space-y-4 bg-card rounded-lg p-5 surface-shadow" onSubmit={async e => {
        e.preventDefault();
        if (busy) return;
        const form = new FormData(e.currentTarget);
        setBusy(true); setError("");
        try {
          await request({ action: "access", name: form.get("name"), email: form.get("email") });
          setSent(true);
        } catch (e) { setError((e as Error).message); }
        finally { setBusy(false); }
      }}>
        <h2 className="text-lg font-bold">Start or resume pre-screening</h2>
        <p>No account required. A private email link opens your form. Drafts are kept for 14 days from first opening, subject to the deadline.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="font-semibold">Full name<input name="name" autoComplete="name" required minLength={2} maxLength={160} className={field} /></label>
          <label className="font-semibold">Institutional email<input name="email" autoComplete="email" type="email" required maxLength={200} className={field} /></label>
        </div>
        {error && <p role="alert" className="font-semibold">{error}</p>}
        <button disabled={busy} className="inline-flex gap-2 items-center bg-brand-600 hover:bg-brand-700 rounded-lg text-white px-4 py-2 font-bold disabled:opacity-70">
          <Mail size={16} />{busy ? "Please wait..." : "Email my private link"}
        </button>
      </form>
    </div>
  );
}
