"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";

export type WindowRow = {
  stream: string;
  title: string;
  state: "open" | "testing" | "scheduled" | "off" | "ended" | "none" | "unavailable";
  round: number | null;
  startsAt: string | null;
  endsAt: string | null;
  now: number;
  publicPath: string;
  /** Present when this person may switch public applications on or off now. */
  toggle: { key: string; version: string; enabled: boolean } | null;
  /** Staff testing through the hidden link; present when this person may switch it. */
  testing: { version: string; on: boolean } | null;
};

const zone = "America/Toronto";
const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-CA", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-CA", {
    timeZone: zone,
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

const tag: Record<WindowRow["state"], [string, string]> = {
  open: ["Open", "bg-emerald-100 text-emerald-900"],
  testing: ["Testing", "bg-amber-100 text-amber-900"],
  scheduled: ["Scheduled", "bg-sky-100 text-sky-900"],
  off: ["Closed", "bg-elevated text-fg"],
  ended: ["Ended", "bg-elevated text-muted"],
  none: ["Not scheduled", "bg-elevated text-muted"],
  unavailable: ["Unavailable", "bg-rose-100 text-rose-900"],
};

function reason(w: WindowRow) {
  if (w.state === "open") return "Taking applications until " + day(w.endsAt!) + ".";
  if (w.state === "testing") return "Closed to the public. Open only through the hidden test link.";
  if (w.state === "scheduled") return "Switched on. Opens by itself on " + day(w.startsAt!) + ".";
  if (w.state === "off") return "Switched off. Nobody can apply until you open it.";
  if (w.state === "ended") return "The closing date has passed. Set new dates below.";
  if (w.state === "unavailable") return "The schedule could not be read. Refresh the page.";
  return "Set dates below to schedule this application.";
}

/** Opens → closes as one line, with today's position marked. */
function Timeline({ w }: { w: WindowRow }) {
  if (!w.startsAt || !w.endsAt) return <div className="h-14" aria-hidden />;
  const a = Date.parse(w.startsAt),
    b = Date.parse(w.endsAt);
  const at = Math.min(1, Math.max(0, (w.now - a) / (b - a)));
  const days = Math.max(0, Math.ceil((b - w.now) / 86400000));
  return (
    <div className="space-y-1.5">
      <div className="relative h-1.5 bg-elevated" aria-hidden>
        <div
          className={
            "absolute inset-y-0 left-0 " +
            (w.state === "open"
              ? "bg-emerald-600"
              : w.state === "testing"
                ? "bg-amber-500"
                : "bg-line-strong")
          }
          style={{ width: at * 100 + "%" }}
        />
        {at > 0 && at < 1 && (
          <div className="absolute -top-1 h-3.5 w-0.5 bg-fg" style={{ left: `calc(${at * 100}% - 1px)` }} />
        )}
      </div>
      <div className="flex justify-between gap-3 text-xs">
        <span>
          <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Opens</span>
          {day(w.startsAt)}
          <span className="block text-[11px] text-subtle">{time(w.startsAt)}</span>
        </span>
        {at > 0 && at < 1 && <span className="self-end text-[11px] text-muted">{days} days left</span>}
        <span className="text-right">
          <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-muted">Closes</span>
          {day(w.endsAt)}
          <span className="block text-[11px] text-subtle">{time(w.endsAt)}</span>
        </span>
      </div>
    </div>
  );
}

function Switch({ w, action }: { w: WindowRow; action: (form: FormData) => void | Promise<void> }) {
  const [asking, setAsking] = useState(false);
  if (!w.toggle) return null;
  const { enabled } = w.toggle;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="stream" value={w.stream} />
      <input type="hidden" name="key" value={w.toggle.key} />
      <input type="hidden" name="version" value={w.toggle.version} />
      {enabled ? (
        <Button size="sm" variant="outline" name="action" value="closed">
          Close applications
        </Button>
      ) : asking ? (
        <>
          <input type="hidden" name="confirm" value="yes" />
          <Button size="sm" name="action" value="open">
            Confirm: open to the public
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => setAsking(false)}>
            Cancel
          </Button>
        </>
      ) : (
        <Button size="sm" type="button" onClick={() => setAsking(true)}>
          Open applications
        </Button>
      )}
    </form>
  );
}

export function IntakeWindows({
  rows,
  toggleAction,
  testingAction,
}: {
  rows: WindowRow[];
  toggleAction: (form: FormData) => void | Promise<void>;
  testingAction: (form: FormData) => void | Promise<void>;
}) {
  return (
    <div className="grid border-y border-line-strong md:grid-cols-3 md:divide-x md:divide-line-strong">
      {rows.map((w) => {
        const [label, tone] = tag[w.state];
        return (
          <section
            key={w.stream}
            className={
              "flex flex-col gap-4 border-b border-line p-4 last:border-b-0 md:border-b-0 " +
              (w.state === "open"
                ? "bg-linear-to-b from-emerald-50 to-transparent"
                : w.state === "testing"
                  ? "bg-linear-to-b from-amber-50 to-transparent"
                  : "")
            }
          >
            <div className="space-y-1">
              <p className="flex items-center gap-2">
                <span className={"px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider " + tone}>
                  {label}
                </span>
                {w.round && <span className="text-xs text-muted">Round {w.round}</span>}
              </p>
              <h2 className="text-base font-bold">{w.title}</h2>
              <p className="text-xs text-muted">{reason(w)}</p>
            </div>
            <Timeline w={w} />
            {w.testing && (
              <form
                action={testingAction}
                className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs"
              >
                <input type="hidden" name="stream" value={w.stream} />
                <input type="hidden" name="version" value={w.testing.version} />
                <span>
                  <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-muted">
                    Staff testing
                  </span>
                  {w.testing.on ? "On: the hidden test link opens the form" : "Off"}
                </span>
                <Button size="sm" variant="outline" name="action" value={w.testing.on ? "off" : "on"}>
                  {w.testing.on ? "Turn off testing" : "Turn on testing"}
                </Button>
              </form>
            )}
            <div
              className={
                "flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 " +
                (w.testing ? "" : "mt-auto")
              }
            >
              <Switch w={w} action={toggleAction} />
              <a
                href={w.publicPath}
                target="_blank"
                rel="noreferrer"
                className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-brand-700"
              >
                Public form <ExternalLink size={12} />
              </a>
            </div>
          </section>
        );
      })}
    </div>
  );
}
