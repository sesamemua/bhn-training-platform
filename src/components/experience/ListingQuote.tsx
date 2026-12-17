"use client";

import { Download } from "lucide-react";
import { listingSlot, quoteInfo, quoteTime, type QuoteFile } from "@/lib/experience/listing";

export function ListingQuote({ file, id }: { file?: QuoteFile; id?: string }) {
  const info = file && quoteInfo(file.name);
  if (!info) return null;
  const label =
    info.source === "web" ? "Listing captured" : info.source === "tab"
      ? "Tab captured"
      : info.source === "upload"
        ? "Screenshot attached"
        : "Quote recorded";
  const content = (
    <>
      <Download size={15} className="shrink-0" /> View snapshot PDF
    </>
  );
  const style = "inline-flex items-center gap-1 text-brand-700 underline";
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span>
        {label} · {quoteTime(info.at)}
      </span>
      {file.preview ? (
        <button
          type="button"
          className={style}
          onClick={() => {
            const link = document.createElement("a");
            link.href = URL.createObjectURL(file.preview!);
            link.download = "listing-snapshot.pdf";
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 2000);
          }}
        >
          {content}
        </button>
      ) : id ? (
        <a className={style} href={"/api/experience-applications/files/" + id + "/" + listingSlot}>
          {content}
        </a>
      ) : null}
    </div>
  );
}

export function ListingValue({ value }: { value: string }) {
  if (value.length < 96 || !URL.canParse(value))
    return <span className="[overflow-wrap:anywhere]">{value}</span>;
  return (
    <details className="min-w-0 text-sm [overflow-wrap:anywhere]">
      <summary className="cursor-pointer font-medium text-brand-700">
        {new URL(value).hostname} · Full URL
      </summary>
      <span className="select-all">{value}</span>
    </details>
  );
}
