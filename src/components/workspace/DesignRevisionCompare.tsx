"use client";

import { useEffect, useRef, useState } from "react";
import { Columns2, X } from "lucide-react";
import type { DesignVersion } from "@/lib/design-review/versions";
import { DesignOutputActions } from "./DesignOutputActions";

export function DesignRevisionCompare({ artworkId, versions }: { artworkId: string; versions: DesignVersion[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(true);
  const latest = versions.at(-1)?.round;
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dialog.current?.close();
    };
    const panel = dialog.current;
    panel?.querySelector("input")?.focus({ preventScroll: true });
    panel?.addEventListener("keydown", escape);
    return () => panel?.removeEventListener("keydown", escape);
  }, [open]);
  const [selection, setSelection] = useState(versions.slice(-2).map(({ round }) => round));
  const [shown, setShown] = useState(selection);
  const compare = versions.filter(({ round }) => shown.includes(round));
  const maxPages = Math.max(0, ...compare.map(({ pages }) => pages.length));
  return <>
    <button type="button" aria-label="Before / after comparison" aria-expanded={open} onClick={() => {
      if (open) dialog.current?.close();
      else { setOpen(true); dialog.current?.show(); }
    }} className="mb-2 inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-2 text-sm font-semibold"><Columns2 size={15} />Compare</button>
    <dialog ref={dialog} onClose={() => setOpen(false)} aria-label="Artwork comparison" className="static mb-3 w-full max-w-full rounded-lg bg-card p-0 text-fg">
      {open &&
      <div className="flex h-full min-h-0 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
          <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={highlight} onChange={e => setHighlight(e.target.checked)} />Highlight changes</label>
          <button type="button" aria-label="Close comparison" onClick={() => dialog.current?.close()} className="rounded-md border border-line p-2"><X size={18} /></button>
          <form className="flex w-full flex-wrap items-end gap-3" onSubmit={(event) => { event.preventDefault(); setShown(selection); }}>
            <fieldset className="flex min-w-0 flex-wrap gap-3"><legend className="text-sm font-semibold">Select 2–4 saved rounds</legend>
              {versions.map(({ round }) => <label key={round} className="flex items-center gap-1.5 text-sm">
                <input type="checkbox" checked={selection.includes(round)} disabled={selection.length >= 4 && !selection.includes(round)}
                  onChange={(event) => setSelection(event.target.checked ? [...selection, round] : selection.filter((r) => r !== round))} /> Round {round}
              </label>)}
            </fieldset>
            <button type="submit" disabled={selection.length < 2} className="rounded-md bg-brand px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Compare selected rounds</button>
          </form>
        </header>
        <div className="max-h-[80dvh] overflow-auto p-1" tabIndex={0} role="region" aria-label="Compared designs. One shared scroll area.">
          <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${compare.length}, minmax(152px, 1fr))` }}>
            {compare.map(({ round, pages }, index) => <div key={round} className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-card p-2">
              <h3 className="text-2xl font-extrabold">{round===latest ? "Current draft" : round===versions.at(-2)?.round ? "Previous draft" : "Earlier draft"}<span className="block text-xs text-muted">Round {round}</span></h3>
              {pages.length > 0 && <DesignOutputActions id={artworkId} round={round} />}
            </div>)}
            {Array.from({ length: maxPages }, (_, index) => compare.map(({ round, pages }, column) => {
              const page = pages[index], peer = column ? compare[0] : compare[compare.length-1];
              const other = peer.pages[index];
              return <div key={`${round}:${index}`} className="min-w-0 self-start rounded-md bg-elevated p-2">
                <p className="mb-2 text-xs font-semibold">Page {index + 1}{highlight && !!page !== !!other && ((column ? page : other) ? " · Added" : " · Removed")}</p>
                {page ? <div className="relative"><img src={page.url} alt={`Round ${round}, page ${index + 1}`} loading="lazy"
                  className="block h-auto w-full bg-white" width={page.w} height={page.h} />
                  {highlight && other && page.key !== other.key && <Changes before={!column}
                    url={`/api/workspace/design-review/${encodeURIComponent(artworkId)}/changes?from=${Math.min(round,peer.round)}&to=${Math.max(round,peer.round)}&page=${index+1}`} />}
                </div> : <p className="text-sm text-muted">No artwork on this page.</p>}
              </div>;
            }))}
          </div>
        </div>
      </div>
      }
    </dialog>
  </>;
}

const pending = new Map<string, Promise<number[][]>>();
function Changes({ url, before }: { url: string; before: boolean }) {
  const [result,setResult] = useState<{url:string; areas:number[][] | null}>();
  useEffect(() => {
    let active = true;
    let request = pending.get(url);
    if (!request) {
      request = fetch(url).then(r => { if (!r.ok) throw Error(); return r.json() as Promise<number[][]>; })
        .finally(() => pending.delete(url));
      pending.set(url, request);
    }
    request.then(areas => { if (active) setResult({url,areas}); }, () => { if (active) setResult({url,areas:null}); });
    return () => { active=false; };
  }, [url]);
  if (result?.url !== url || !result.areas) return <span role="status" className="absolute bottom-0 left-0 bg-card p-1 text-xs">{result?.url===url ? "Highlights unavailable" : "Comparing…"}</span>;
  return <svg aria-label={before ? "Previous changed areas" : "Current changed areas"} className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
    <path fill={before ? "#ff3460" : "#00dc93"} opacity=".29" d={result.areas.map(([x,y,w]) => `M${x} ${y}h${w}v1.05h-${w}Z`).join("")} />
  </svg>;
}
