"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import type { ReviewOutputTool } from "@/lib/page-review/media-tools";

function downloadPdf(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

// Isolate the PDF from the application shell, comments, and any open dialog.
function printPdf(url: string, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.title = "Print review PDF";
    frame.tabIndex = -1;
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;pointer-events:none;border:0";
    const dispose = () => {
      frame.remove();
      URL.revokeObjectURL(url);
    };
    const fail = () => {
      clearTimeout(timeout);
      dispose();
      reject(new Error("Download the PDF to print it in your PDF viewer."));
    };
    const timeout = window.setTimeout(fail, 20000);
    signal.addEventListener("abort", fail, { once: true });
    frame.onerror = fail;
    frame.onload = () => {
      clearTimeout(timeout);
      signal.removeEventListener("abort", fail);
      try {
        if (!frame.contentWindow) return fail();
        frame.contentWindow.focus();
        frame.contentWindow.print();
        // Some browsers return from print() before the dialog is dismissed.
        window.setTimeout(dispose, 120000);
        resolve();
      } catch { fail(); }
    };
    frame.src = url;
    document.body.appendChild(frame);
  });
}

export function ReviewOutputActions({ tool, className }: { tool: ReviewOutputTool; className?: string }) {
  const [busy, setBusy] = useState<"print" | "download" | null>(null);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  if (tool.kind === "print-layout") {
    return <button type="button" className={className} onClick={tool.print}><Printer size={15} /> Print / Save PDF</button>;
  }

  const output = async (action: "print" | "download") => {
    if (active.current) return;
    const request = active.current = new AbortController();
    setBusy(action);
    setError("");
    try {
      const response = await fetch(tool.url, { signal: request.signal, cache: "no-store", mode: "same-origin" });
      if (response.status === 403 || response.redirected) throw new Error("Sign in again to access this file.");
      if (response.status === 404) throw new Error("This round is unavailable. Refresh the review.");
      if (!response.ok || response.headers.get("content-type") !== "application/pdf") {
        throw new Error("Could not prepare this PDF. Please retry.");
      }
      const file = await response.blob();
      if (request.signal.aborted) return;
      const url = URL.createObjectURL(file);
      if (action === "print") await printPdf(url, request.signal);
      else downloadPdf(url, response.headers.get("content-disposition")?.match(/filename="([\w-]+\.pdf)"/)?.[1] ?? `Review-R${tool.round}.pdf`);
    } catch (e) {
      if (!request.signal.aborted) setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Could not load the PDF. Please retry.");
    } finally {
      active.current = null;
      if (!request.signal.aborted) setBusy(null);
    }
  };
  const button = "inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold disabled:opacity-60";
  return <div role="group" aria-label={`Round ${tool.round} PDF`} aria-busy={!!busy} className="flex min-w-0 flex-wrap items-center gap-1.5 print:hidden">
    <button type="button" disabled={!!busy} onClick={() => output("download")} title={`Download Round ${tool.round} as PDF without comments`}
      className={`${button} bg-brand text-white hover:brightness-95`}>
      {busy === "download" ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}Download PDF
    </button>
    <button type="button" disabled={!!busy} onClick={() => output("print")} title={`Print Round ${tool.round} without comments`}
      className={`${button} border border-line bg-card text-fg hover:bg-elevated`}>
      {busy === "print" ? <Loader2 size={15} className="animate-spin" /> : <Printer size={15} />}Print
    </button>
    {error && <span role="alert" className="basis-full text-xs font-medium text-fg">{error}</span>}
  </div>;
}
