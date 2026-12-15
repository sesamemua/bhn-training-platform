import type { Metadata } from "next";
import { PublicLift } from "@/components/equip/PublicLift";
import { liftConfigured } from "@/lib/equip/lift-private";
import { acceptingLift, liftWindow } from "@/lib/equip/lift-window";
import { formatDeadlineEastern } from "@/lib/equip/deadlines";
import { mailConfigured } from "@/lib/mail";

export const metadata: Metadata = {
  title: "VentureLift Round 8 | Pre-screening",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

export default async function PublicLiftPage() {
  const window = await liftWindow();
  const open = window && acceptingLift(window, new Date());
  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 text-fg">
      <header className="mb-6 space-y-2">
        <p className="text-xs font-bold text-muted">BioHubNet EQUIP / Round 8</p>
        <h1 className="text-3xl font-bold">VentureLift pre-screening</h1>
        {open && <p className="text-sm font-semibold">Deadline: {formatDeadlineEastern(window.until)}</p>}
      </header>
      {!open ? <p role="status">Round 8 pre-screening is closed.</p> :
        !liftConfigured() || !mailConfigured() ? <p role="status">Private application links are temporarily unavailable.</p> :
        <PublicLift />}
    </main>
  );
}
