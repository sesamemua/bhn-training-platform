"use client";

/**
 * What each plan keeps from ticket sales, for a ticket count and price the
 * slider sets. One bar per plan: card fee (Stripe, which every plan pays),
 * the platform's own cut, and any yearly plan price. Example numbers, not
 * our registrations; the sliders are the point.
 */
import { useState } from "react";
import { FEE_PLANS, STRIPE_FIXED_CAD, STRIPE_PCT } from "@/lib/symposium/event-apps";

const cad = (v: number) => `$${Math.round(v).toLocaleString("en-CA")}`;

export function EventAppsFees() {
  const [tickets, setTickets] = useState(150);
  const [price, setPrice] = useState(75);
  const sales = tickets * price;
  const rows = FEE_PLANS.map((p) => {
    const card = tickets * (price * STRIPE_PCT + (price > 0 ? STRIPE_FIXED_CAD : 0));
    const cut = sales * p.pct;
    return { ...p, card, cut, total: card + cut + p.planCad };
  });
  const max = Math.max(...rows.map((r) => r.total), 1);
  const cheapest = Math.min(...rows.map((r) => r.total));

  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <label htmlFor="ea-tickets" className="flex items-center gap-2 text-[12px] font-semibold text-fg">
          Tickets
          <input id="ea-tickets" type="range" min={20} max={400} step={10} value={tickets}
            onChange={(e) => setTickets(Number(e.target.value))} className="w-36 accent-brand-600" />
          <span className="w-9 font-mono tabular-nums">{tickets}</span>
        </label>
        <label htmlFor="ea-price" className="flex items-center gap-2 text-[12px] font-semibold text-fg">
          Price
          <input id="ea-price" type="range" min={0} max={250} step={5} value={price}
            onChange={(e) => setPrice(Number(e.target.value))} className="w-36 accent-brand-600" />
          <span className="w-12 font-mono tabular-nums">{cad(price)}</span>
        </label>
        <span className="text-[11.5px] text-subtle">Sales {cad(sales)} · example numbers, CAD</span>
        <span className="ml-auto flex flex-wrap gap-3 text-[10.5px] text-subtle">
          <span className="flex items-center gap-1"><i className="h-2 w-3 rounded-sm bg-slate-400" />Card fee</span>
          <span className="flex items-center gap-1"><i className="h-2 w-3 rounded-sm bg-amber-500" />Platform cut</span>
          <span className="flex items-center gap-1"><i className="h-2 w-3 rounded-sm bg-violet-500" />Plan, per year</span>
        </span>
      </div>
      <ul className="mt-3 space-y-1.5">
        {rows.map((r) => (
          <li key={r.name} className="grid grid-cols-[9.5rem_1fr_9rem] items-center gap-3 text-[12px]">
            <span className="truncate font-semibold text-fg">
              {r.name}
              {r.planNote && <span className="block truncate text-[10.5px] font-normal text-subtle">{r.planNote}</span>}
            </span>
            <span className="flex h-3.5 overflow-hidden rounded-sm bg-white" aria-hidden>
              <span className="bg-slate-400" style={{ width: `${(r.card / max) * 100}%` }} />
              <span className="bg-amber-500" style={{ width: `${(r.cut / max) * 100}%` }} />
              <span className="bg-violet-500" style={{ width: `${(r.planCad / max) * 100}%` }} />
            </span>
            <span className="text-right font-mono tabular-nums text-fg">
              {cad(r.total)}
              <span className="ml-1 text-[10.5px] text-subtle">
                {sales > 0 ? `${((r.total / sales) * 100).toFixed(1)}%` : "—"}
              </span>
              {r.total === cheapest && (
                <span className="ml-1 rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-emerald-700">Least</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-subtle">
        Domestic cards. Luma's US-dollar plan price is an estimate at 1.38. Fourwaves lets you pass its 3% on to registrants.
      </p>
    </div>
  );
}
