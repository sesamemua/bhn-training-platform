"use client";
/**
 * "Reset numbers" — sits in the page header under Pause snow, on pages
 * that carry a number in the menu. Clears that page's number for the
 * signed-in person; on Workspace home it clears all of them. Which page
 * owns which number: PAGE_BADGES in workspace-queue-rules.ts.
 */
import { useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BellOff } from "lucide-react";
import { badgeForPage, type WorkspaceBadgeKey } from "@/lib/admin/workspace-queue-rules";
import { useBadgeCounts } from "./LayoutBanners";

export function ResetNumbersButton({ className }: { className?: string }) {
  const counts = useBadgeCounts();
  const badge = badgeForPage(usePathname());
  if (!counts || !badge) return null;
  return <Button badge={badge} count={counts[badge] ?? 0} className={className} />;
}

function Button({ badge, count, className }: { badge: WorkspaceBadgeKey; count: number; className?: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const all = badge === "workspace-total";

  async function reset() {
    setSaving(true);
    setFailed(false);
    const ok = await fetch("/api/profile/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resetBadge: badge }),
    }).then((r) => r.ok, () => false);
    setSaving(false);
    setFailed(!ok);
    if (ok) startRefresh(() => router.refresh());
  }

  const busy = saving || refreshing;
  return (
    <button
      type="button"
      onClick={reset}
      disabled={busy || count === 0}
      className={className}
      title={`${all ? "Clears every Workspace number" : "Clears this page's number"} for you only. Nothing is deleted; new items count again.`}
    >
      <BellOff size={12} aria-hidden="true" />
      <span aria-live="polite">
        {busy ? "Resetting…"
          : failed ? "Not reset. Try again"
          : count === 0 ? "No new notifications"
          : `${all ? "Reset all notifications" : "Reset notifications"} (${count})`}
      </span>
    </button>
  );
}
