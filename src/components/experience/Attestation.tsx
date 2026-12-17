"use client";

import { useRef, useState } from "react";
import { Check, Download, ShieldCheck, Trash2, Upload } from "lucide-react";
import type { Stream } from "@/lib/experience/applications";
import { testAttestation } from "@/lib/experience/test-attestation";
import { Button } from "@/components/ui/Button";

type Owner = { scope: string; revision: number };
function ownerHeaders({ scope, revision }: Owner) {
  return { "x-bhn-scope": scope, "x-bhn-revision": String(revision) };
}

export function RestrictedDownload({
  stream,
  access,
}: {
  stream: Stream;
  access: Owner | { staffApplication: string };
}) {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  async function download() {
    setBusy(true);
    setError(false);
    try {
      const staff = "staffApplication" in access;
      const response = await fetch("/api/experience-applications/" + stream + "/attestation/download", {
        method: "POST",
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: {
          "x-bhn-application": "v7",
          ...(staff ? { "x-bhn-role": "staff", "content-type": "application/json" } : ownerHeaders(access)),
        },
        body: staff ? JSON.stringify({ id: access.staffApplication }) : undefined,
      });
      if (!response.ok || response.headers.get("content-type") !== "application/pdf") throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "attestation.pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <Button type="button" variant="outline" loading={busy} onClick={download}>
        <Download size={15} />
        Download signed attestation
      </Button>
      {error && <p role="alert">Download unavailable. Refresh and check your access.</p>}
    </div>
  );
}

type Props = Owner & {
  stream: Stream;
  onTestFile?: (file: File | null) => void;
  received: boolean;
  dirty: boolean;
  ensureDraft?: () => Promise<number | undefined>;
  onUploaded: (revision: number) => void;
  setBusy: (value: boolean) => void;
};
export function Attestation({
  scope,
  revision,
  stream,
  onTestFile,
  received,
  dirty,
  ensureDraft,
  onUploaded,
  setBusy,
}: Props) {
  const [pdf, setPdf] = useState<File>();
  const picker = useRef<HTMLInputElement>(null);
  const [signed, setSigned] = useState(false);
  const [message, setMessage] = useState("");
  async function upload() {
    if (!pdf || !signed || onTestFile || !scope) return;
    if (!/\.pdf$/i.test(pdf.name) || pdf.type !== "application/pdf" || !pdf.size || pdf.size > 5242880) {
      setMessage("Choose a PDF of up to 5 MB.");
      return;
    }
    setBusy(true);
    setMessage("Uploading securely...");
    try {
      const savedRevision = dirty || !revision ? await ensureDraft?.() : revision;
      if (!savedRevision) {
        setMessage("Draft not saved. Check your answers and retry the upload.");
        return;
      }
      // Send only bytes. No multipart file names, URL parameters, portal media or email.
      const res = await fetch("/api/experience-applications/" + stream + "/attestation", {
        method: "POST",
        body: pdf,
        cache: "no-store",
        redirect: "error",
        referrerPolicy: "no-referrer",
        headers: {
          "x-bhn-application": "v7",
          "x-bhn-confirm": "signed",
          "content-type": "application/pdf",
          ...ownerHeaders({ scope, revision: savedRevision }),
        },
      });
      const result = await res.json();
      if (!res.ok || result.revision !== savedRevision + 1) {
        setMessage(result.error || "Could not confirm upload. Refresh the application.");
        return;
      }
      onUploaded(result.revision);
      setPdf(undefined);
      if (picker.current) picker.current.value = "";
      setSigned(false);
      setMessage("");
    } catch {
      setMessage("Could not confirm upload. Refresh before trying again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="mt-6 space-y-3 border-y border-line bg-linear-to-b from-elevated to-transparent p-4 text-sm"
      aria-labelledby="protected-heading"
    >
      <h2 className="flex items-center gap-2 font-bold text-base" id="protected-heading">
        <ShieldCheck size={19} className="shrink-0" />
        Research security attestation
      </h2>
      <a
        href="/templates/knowledge-exchange-attestation.pdf"
        download="knowledge-exchange-attestation.pdf"
        className="inline-flex items-center gap-2 font-medium text-brand-700 underline"
      >
        <Download size={16} /> Download form (PDF)
      </a>
      {onTestFile ? (
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-line-strong bg-brand-50 px-2.5 py-2 font-semibold text-brand-800 focus-within:ring-2 focus-within:ring-brand-500">
            <Upload size={16} />
            {received ? "Replace PDF" : "Attach completed PDF"}
            <input
              id="protected-pdf"
              type="file"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              autoComplete="off"
              accept="application/pdf,.pdf"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (!file) return;
                setBusy(true);
                setMessage("");
                try {
                  const copy = await testAttestation(file);
                  if (copy) onTestFile(copy);
                  else setMessage("Complete the attestation before attaching it.");
                } catch {
                  setMessage("Choose a readable attestation PDF up to 5 MB.");
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
          {received && (
            <div className="inline-flex items-center">
              <span role="status" className="inline-flex items-center gap-1">
                <Check size={16} /> Attached
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                title="Remove PDF"
                aria-label="Remove PDF"
                onClick={() => {
                  setMessage("");
                  onTestFile(null);
                }}
              >
                <Trash2 size={16} />
              </Button>
            </div>
          )}
          {message && <p role="alert">{message}</p>}
        </div>
      ) : !scope ? (
        <p role="alert">Secure upload is unavailable. Save your draft and return later.</p>
      ) : (
        <>
          {received && (
            <p role="status" className="font-semibold">
              Signed PDF received · Revision {revision}
            </p>
          )}
          {received && <RestrictedDownload stream={stream} access={{ scope, revision }} />}
          <label className="block font-medium" htmlFor="protected-pdf">
            {received ? "Replace signed PDF" : "Attach completed PDF"} (read-only, up to 5 MB)
          </label>
          <input
            ref={picker}
            id="protected-pdf"
            type="file"
            autoComplete="off"
            className="block w-full file:mr-3 file:border-0 file:bg-brand-50 file:px-3 file:py-2 file:text-brand-800"
            accept="application/pdf,.pdf"
            onChange={(event) => {
              setPdf(event.target.files?.[0]);
              setSigned(false);
              setMessage("");
            }}
          />
          <label className="flex items-start gap-2">
            <input
              className="mt-1"
              type="checkbox"
              checked={signed}
              onChange={(e) => setSigned(e.target.checked)}
            />
            I confirm this is my completed, signed attestation PDF. It contains no risk assessment, mitigation
            plan or unrelated documents.
          </label>
          <Button type="button" disabled={!pdf || !signed} onClick={upload}>
            <Upload size={15} />
            {received ? "Replace signed attestation" : "Upload signed attestation"}
          </Button>
          {message && <p role="status">{message}</p>}
        </>
      )}
    </section>
  );
}
