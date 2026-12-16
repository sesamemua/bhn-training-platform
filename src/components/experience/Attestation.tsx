"use client";

import { useState } from "react";
import { Download, ShieldCheck, Upload } from "lucide-react";
import { originals, type Stream } from "@/lib/experience/applications";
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
  sample: boolean;
  received: boolean;
  dirty: boolean;
  onUploaded: (revision: number) => void;
  setBusy: (value: boolean) => void;
};
export function Attestation({
  scope,
  revision,
  stream,
  sample,
  received,
  dirty,
  onUploaded,
  setBusy,
}: Props) {
  const [pdf, setPdf] = useState<File>();
  const [signed, setSigned] = useState(false);
  const [message, setMessage] = useState("");
  async function upload() {
    if (!pdf || !signed || sample || !scope || dirty || !revision) return;
    if (!/\.pdf$/i.test(pdf.name) || pdf.type !== "application/pdf" || !pdf.size || pdf.size > 5242880) {
      setMessage("Choose a PDF of up to 5 MB.");
      return;
    }
    setBusy(true);
    setMessage("Uploading securely...");
    try {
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
          ...ownerHeaders({ scope, revision }),
        },
      });
      const result = await res.json();
      if (!res.ok || result.revision !== revision + 1) {
        setMessage(result.error || "Could not confirm upload. Refresh the application.");
        return;
      }
      onUploaded(result.revision);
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
        Signed research security attestation (PDF)
      </h2>
      <a
        href={originals.attestation}
        className="font-medium text-brand-700 underline"
        target="_blank"
        rel="noreferrer"
      >
        Official attestation form
      </a>
      <p>
        Protected B when completed. Use one read-only PDF, up to 5 MB. Do not email it or include it with your
        letters, CV or other documents.
      </p>
      <p>
        Only you and designated BioHubNet staff can retrieve this file. Changing answers requires a new
        upload.
      </p>
      {!sample && !scope ? (
        <p role="alert">Secure upload is unavailable. Save your draft and return later.</p>
      ) : dirty || !revision ? (
        <p role="status">Save your draft before attaching the signed PDF.</p>
      ) : (
        <>
          {received && (
            <p role="status" className="font-semibold">
              {sample ? "Sample attestation attached" : "Signed PDF received"} · Revision {revision}
            </p>
          )}
          {sample ? (
            <Button type="button" variant="outline" onClick={() => onUploaded(revision + 1)}>
              {received ? "Replace sample attestation" : "Attach sample attestation"}
            </Button>
          ) : (
            <>
              {received && <RestrictedDownload stream={stream} access={{ scope, revision }} />}
              <label className="block font-medium" htmlFor="protected-pdf">
                {received ? "Replace signed PDF" : "Select signed PDF"}
              </label>
              <input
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
                I confirm this is my completed, signed attestation PDF. It contains no risk assessment,
                mitigation plan or unrelated documents.
              </label>
              <Button type="button" disabled={!pdf || !signed} onClick={upload}>
                <Upload size={15} />
                {received ? "Replace signed attestation" : "Upload signed attestation"}
              </Button>
              {message && <p role="status">{message}</p>}
            </>
          )}
        </>
      )}
    </section>
  );
}
