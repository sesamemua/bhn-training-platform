/**
 * Workspace → 2026 Symposium → Event apps.
 *
 * Luma (what the Symposium registers through today), the portal's own
 * registration, and Fourwaves, side by side: what each does, what it
 * costs, and which of Fourwaves' ideas are worth borrowing. Everything on
 * the page comes from src/lib/symposium/event-apps.ts, with a numbered
 * source for each claim.
 */
import { redirect } from "next/navigation";
import { Scale } from "lucide-react";
import { requireRole, deniedRedirect } from "@/lib/auth";
import { PageHero } from "@/components/ui/PageHero";
import { FullWidthWhenCollapsed } from "@/components/workspace/FullWidthWhenCollapsed";
import { EventAppsCompare } from "@/components/workspace/EventAppsCompare";

export const metadata = { title: "Event apps compared", robots: { index: false, follow: false } };

export default async function SymposiumEventAppsPage() {
  if (!(await requireRole("admin").catch(() => null))) {
    redirect(await deniedRedirect("/admin/workspace/symposium-2026/event-apps"));
  }
  return (
    <>
      <FullWidthWhenCollapsed />
      <PageHero eyebrow="2026 Symposium" title="Event apps compared" icon={<Scale />} />
      <EventAppsCompare />
    </>
  );
}
