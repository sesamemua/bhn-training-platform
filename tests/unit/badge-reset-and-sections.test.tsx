import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { Sidebar } from "../../src/components/lms/Sidebar";
import { ResetNumbersButton } from "../../src/components/layout/ResetNumbersButton";
import { LayoutBannerProvider } from "../../src/components/layout/LayoutBanners";
import { parsePrefs } from "../../src/lib/preferences/active";
import { cleanSections, moveSection, orderSections } from "../../src/lib/preferences/sections";
import {
  badgeForPage, latest, parseBadgeResets, remindersSince, socialSince, type WorkspaceQueueCounts,
} from "../../src/lib/admin/workspace-queue-rules";

const router = { refresh() {}, push() {} } as unknown as AppRouterInstance;
const at = new Date("2026-12-22T15:00:00Z");

function header(path: string, badgeCounts?: WorkspaceQueueCounts) {
  return renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <PathnameContext.Provider value={path}>
        <LayoutBannerProvider data={{ actingAs: null, isDemo: false, demoExpiresAt: null, showUnverifiedBanner: false, email: null, badgeCounts }}>
          <ResetNumbersButton />
        </LayoutBannerProvider>
      </PathnameContext.Provider>
    </AppRouterContext.Provider>,
  );
}

test("the header offers a reset only for the number its own page carries", () => {
  const counts = { "newsletter-attention": 12, "social-attention": 51, "workspace-total": 80 };
  assert.match(header("/admin/workspace/marketing/newsletter", counts), /Reset notifications \(12\)/);
  assert.match(header("/admin/workspace/marketing/social", counts), /Reset notifications \(51\)/);
  assert.match(header("/admin/workspace", counts), /Reset all notifications \(80\)/);
  assert.match(header("/admin/equip", counts), /No new notifications/);
  assert.doesNotMatch(header("/admin/users", counts), /otifications/);
  assert.doesNotMatch(header("/admin/workspace/marketing/social"), /otifications/, "not staff: no numbers, no button");
  assert.equal(badgeForPage(null), null);
});

test("after a reset only later arrivals count", () => {
  assert.deepEqual(socialSince(at), {
    OR: [
      { createdAt: { gt: at } },
      { status: { in: ["approved", "scheduled"] }, OR: [{ scheduledFor: { gt: at } }, { approvedAt: { gt: at } }] },
    ],
  });
  assert.deepEqual(remindersSince(at).OR?.[0], { scheduledFor: { gt: "2026-12-22" } });
  const earlier = new Date("2026-12-01T00:00:00Z");
  assert.equal(latest(earlier, at), at);
  assert.equal(latest(null, at), at);
  assert.equal(latest(earlier, undefined), earlier);
});

test("stored preferences keep resets and order, and drop junk", () => {
  const prefs = parsePrefs({
    hidden: ["a"], order: [],
    sections: ["workspace", "nope", "equip", "workspace"],
    badgeResets: { "social-attention": at.toISOString(), "equip-review": "never", other: at.toISOString() },
  });
  assert.deepEqual(prefs.sections, ["workspace", "equip"]);
  assert.deepEqual(prefs.badgeResets, { "social-attention": at.toISOString() });
  assert.deepEqual(parsePrefs(null), { hidden: [], order: [] });
  assert.deepEqual(parseBadgeResets("x"), {});
  assert.deepEqual(cleanSections("workspace"), []);
});

test("sections: saved first, the rest as usual; moves stop at the ends", () => {
  const shown = ["experience", "equip", "workspace"] as const;
  assert.deepEqual(orderSections(shown), [...shown]);
  assert.deepEqual(orderSections(shown, ["workspace"]), ["workspace", "experience", "equip"]);
  assert.deepEqual(moveSection(shown, "workspace", -1), ["experience", "workspace", "equip"]);
  assert.deepEqual(moveSection(shown, "experience", -1), [...shown]);
});

test("the menu follows the saved order", () => {
  const render = (sectionOrder?: string[]) => {
    const html = renderToStaticMarkup(
      <AppRouterContext.Provider value={router}>
        <PathnameContext.Provider value="/dashboard">
          <Sidebar role="superadmin" realRole="superadmin" user={{ name: "T", email: "t@example.com" }} sectionOrder={sectionOrder} />
        </PathnameContext.Provider>
      </AppRouterContext.Provider>,
    );
    return [...html.matchAll(/aria-label="Move (\w+) up"/g)].map((m) => m[1]);
  };
  assert.deepEqual(render(), ["EXPERIENCE", "EQUIP", "WORKSPACE"]);
  assert.deepEqual(render(["workspace"]), ["WORKSPACE", "EXPERIENCE", "EQUIP"]);
});
