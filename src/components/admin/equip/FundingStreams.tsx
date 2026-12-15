import Link from "next/link";
import { Beaker, Layers3, Lightbulb, Rocket, TrendingUp } from "lucide-react";
import { STREAM_META, type EquipStream } from "@/lib/equip/types";

// Accelerate is a navigation destination only, never an alias for VentureLift.
export const ACCELERATE = "venture_lift_accelerate";
type View = EquipStream | typeof ACCELERATE | "all";
const views = [
  { id: "venture_connect", label: STREAM_META.venture_connect.name, icon: Beaker },
  { id: "venture_lift", label: STREAM_META.venture_lift.name, icon: Rocket },
  { id: "innovation_fellowship", label: STREAM_META.innovation_fellowship.name, icon: Lightbulb },
  { id: ACCELERATE, label: "VentureLift Accelerate", icon: TrendingUp },
  { id: "all", label: "All streams", icon: Layers3 },
] as const;

export function fundingView(stream: string | undefined, fallback: View): View {
  return views.find(v => v.id === stream)?.id ?? fallback;
}

export function FundingStreams({ selected, overview = false }: { selected: View; overview?: boolean }) {
  const path = overview ? "/admin/equip/overview" : "/admin/equip";
  return (
    <nav aria-label="Funding streams" className="@container">
      <div className="grid grid-cols-2 gap-1.5 @4xl:grid-cols-[1fr_1fr_1.15fr_1.15fr_auto]">
        {views.map(({ id, label, icon: Icon }) => (
          <Link key={id} href={path + "?stream=" + id} aria-current={selected === id ? "page" : undefined}
            className={"flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-lg px-2 py-3 text-center text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 " +
              (id === "all" ? "col-span-2 @4xl:col-span-1 " : "") +
              (selected === id ? "bg-fg text-[color:var(--bg)]" : "bg-elevated text-fg hover:bg-brand-500/15")}>
            <Icon size={16} aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
            {(id === ACCELERATE || id === "innovation_fellowship") &&
              <span className="text-xs font-normal">Upcoming</span>}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function AccelerateView({ overview = false }: { overview?: boolean }) {
  return (
    <div className="space-y-6">
      <FundingStreams selected={ACCELERATE} overview={overview} />
      <section className="space-y-2">
        <p className="text-sm font-semibold text-muted">EQUIP / Upcoming</p>
        <h1 className="text-2xl font-bold">VentureLift Accelerate</h1>
        <p className="text-sm text-muted">Applications are not open yet.</p>
      </section>
    </div>
  );
}
