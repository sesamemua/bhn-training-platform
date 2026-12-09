/**
 * Event apps compared: Luma, the portal's own registration and Fourwaves.
 *
 * Server component, no state. The verdict comes first as plain text, then
 * the ideas worth borrowing (numbered, so they can be named in a
 * meeting), the side-by-side table, what each costs, and the numbered
 * sources every claim points at. All content lives in
 * src/lib/symposium/event-apps.ts.
 */
import { ExternalLink } from "lucide-react";
import { EVENT_APPS, APP_COLUMNS, type AppKey, type Cell, type Support } from "@/lib/symposium/event-apps";
import { EventAppsFees } from "@/components/workspace/EventAppsFees";

const TAG: Record<Support, { label: string; cls: string }> = {
  yes: { label: "Yes", cls: "bg-emerald-50 text-emerald-700" },
  partial: { label: "Partly", cls: "bg-amber-50 text-amber-800" },
  paid: { label: "Paid add-on", cls: "bg-violet-50 text-violet-700" },
  no: { label: "No", cls: "bg-rose-50 text-rose-700" },
  unclear: { label: "Unclear", cls: "bg-slate-100 text-slate-600" },
};
const ORDER: Support[] = ["yes", "partial", "paid", "unclear", "no"];
const BAR: Record<Support, string> = {
  yes: "bg-emerald-500 text-white",
  partial: "bg-amber-400 text-amber-950",
  paid: "bg-violet-500 text-white",
  no: "bg-rose-200 text-rose-800",
  unclear: "bg-slate-300 text-slate-700",
};
const PILL = "inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-semibold";
const CARD = "rounded-xl border-2 border-line-strong bg-card p-4 sm:p-5";
const LABEL = "text-[10px] font-bold uppercase tracking-[0.16em] text-subtle";

function Refs({ src }: { src?: number[] }) {
  if (!src?.length) return null;
  return (
    <sup className="ml-0.5 whitespace-nowrap text-[9.5px] font-semibold text-subtle">
      [
      {src.map((n, i) => (
        <span key={n}>
          {i > 0 && ","}
          <a href={`#src-${n}`} className="hover:text-brand-700 hover:underline">
            {n}
          </a>
        </span>
      ))}
      ]
    </sup>
  );
}

function CellView({ cell }: { cell: Cell }) {
  const tag = TAG[cell.s];
  return (
    <div className="flex flex-col items-start gap-1">
      <span className={`${PILL} ${tag.cls}`}>{tag.label}</span>
      <span className="text-[12px] leading-snug text-muted">
        {cell.note}
        <Refs src={cell.src} />
      </span>
    </div>
  );
}

export function EventAppsCompare() {
  const d = EVENT_APPS;
  const total = d.groups.reduce((t, g) => t + g.rows.length, 0);
  const counts = (app: AppKey) => {
    const c: Record<Support, number> = { yes: 0, partial: 0, paid: 0, no: 0, unclear: 0 };
    for (const g of d.groups) for (const r of g.rows) c[r[app].s]++;
    return c;
  };
  return (
    <div className="@container mt-6 space-y-5">
      {/* 1. Verdict: plain text first, coverage drawn beside it. */}
      <section className={`${CARD} grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_24rem]`}>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className={LABEL}>Verdict</p>
            <span className={`${PILL} bg-slate-100 text-slate-600`}>Checked {d.readOn}</span>
          </div>
          <p className="mt-1.5 max-w-[80ch] text-[14px] leading-relaxed text-fg">
            {d.verdict}
            <Refs src={d.verdictSrc} />
          </p>
        </div>
        <div className="rounded-lg bg-slate-50 p-3">
          <p className={LABEL}>Coverage · {total} features</p>
          <ul className="mt-2 space-y-2">
            {APP_COLUMNS.map((c) => (
              <li key={c.key} className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-[12px]">
                <span className="font-semibold text-fg">{c.name}</span>
                <span className="flex h-4 overflow-hidden rounded-sm bg-white">
                  {ORDER.map((k) => {
                    const v = counts(c.key)[k];
                    return v ? (
                      <span key={k} title={`${TAG[k].label}: ${v}`} style={{ width: `${(v / total) * 100}%` }}
                        className={`flex items-center justify-center text-[9.5px] font-bold ${BAR[k]}`}>
                        {v}
                      </span>
                    ) : null;
                  })}
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-subtle">
            {ORDER.map((k) => (
              <span key={k} className="flex items-center gap-1">
                <i className={`h-2 w-3 rounded-sm ${BAR[k]}`} />
                {TAG[k].label}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Ideas worth borrowing, numbered. */}
      <section className={CARD}>
        <p className={LABEL}>Worth borrowing from Fourwaves</p>
        <ol className="mt-3 grid gap-3 @3xl:grid-cols-2 @6xl:grid-cols-3">
          {d.ideas.map((idea, i) => (
            <li key={idea.title} className="flex gap-3 rounded-lg bg-slate-50 p-3">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-700 text-[12px] font-bold text-white">
                {i + 1}
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-fg">{idea.title}</p>
                <p className="mt-0.5 text-[12px] leading-snug text-muted">
                  {idea.what}
                  <Refs src={idea.src} />
                </p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <span className={`${PILL} bg-sky-50 text-sky-700`}>{idea.fit}</span>
                  <span className={`${PILL} bg-slate-100 text-slate-700`}>
                    {idea.effort === "S" ? "Small build" : idea.effort === "M" ? "Medium build" : "Large build"}
                  </span>
                  {idea.builds && <span className={`${PILL} bg-emerald-50 text-emerald-700`}>Builds on {idea.builds}</span>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* 3. Side by side. */}
      <section className={CARD}>
        <p className={LABEL}>Side by side</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[56rem] border-collapse text-left">
            <thead>
              <tr className="border-b-2 border-line-strong">
                <th className="w-[19%] py-2 pr-3 text-[11px] font-bold uppercase tracking-[0.12em] text-subtle">What</th>
                {APP_COLUMNS.map((c) => (
                  <th key={c.key} className="w-[27%] py-2 pr-3 align-bottom">
                    <span className="block text-[14px] font-bold text-fg">{c.name}</span>
                    <span className="block text-[11px] font-normal text-subtle">{c.role}</span>
                  </th>
                ))}
              </tr>
            </thead>
            {d.groups.map((g) => (
              <tbody key={g.title}>
                <tr>
                  <th colSpan={4} className="pt-4 pb-1.5 text-[10.5px] font-bold uppercase tracking-[0.14em] text-subtle">
                    {g.title}
                  </th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.label} className="border-t border-line align-top">
                    <th className="py-2.5 pr-3 text-[12.5px] font-semibold text-fg">{r.label}</th>
                    {APP_COLUMNS.map((c) => (
                      <td key={c.key} className="py-2.5 pr-3">
                        <CellView cell={r[c.key]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </section>

      {/* 4. What it costs. */}
      <section className={CARD}>
        <p className={LABEL}>What it costs</p>
        <div className="mt-3">
          <EventAppsFees />
        </div>
        <div className="mt-3 grid gap-3 @3xl:grid-cols-3">
          {APP_COLUMNS.map((c) => {
            const p = d.pricing[c.key];
            return (
              <div key={c.key} className="rounded-lg bg-slate-50 p-3">
                <p className="text-[13px] font-bold text-fg">{c.name}</p>
                <p className="mt-0.5 text-[12.5px] font-semibold text-fg">
                  {p.headline}
                  <Refs src={p.src} />
                </p>
                <ul className="mt-1.5 space-y-1 text-[12px] leading-snug text-muted">
                  {p.lines.map((l) => (
                    <li key={l.text}>
                      {l.text}
                      <Refs src={l.src} />
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      {/* 5. Sources. */}
      <section className={CARD}>
        <p className={LABEL}>Sources · read {d.readOn}</p>
        <ol className="mt-2 grid gap-x-6 gap-y-1 @3xl:grid-cols-2">
          {d.sources.map((s) => (
            <li key={s.n} id={`src-${s.n}`} className="flex gap-2 text-[12px] leading-snug">
              <span className="w-6 shrink-0 text-right font-mono text-subtle">{s.n}</span>
              {s.url.startsWith("/") ? (
                <a href={s.url} className="min-w-0 text-brand-700 hover:underline">{s.label}</a>
              ) : (
                <a href={s.url} target="_blank" rel="noreferrer" className="min-w-0 text-brand-700 hover:underline">
                  {s.label}
                  <ExternalLink size={11} aria-hidden className="ml-1 inline align-[-1px]" />
                </a>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
