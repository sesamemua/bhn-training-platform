/** Where courses are off, no live page may still talk about them. */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { pausedApiPrefixesEnvValue, pausedPagePrefixesEnvValue } from "../../deploy/paused-routes.mjs";

// Set before the dynamic imports: some components read this once, as the build does.
process.env.NEXT_PUBLIC_PAUSED_PREFIXES = pausedPagePrefixesEnvValue();
process.env.NEXT_PUBLIC_PAUSED_API_PREFIXES = pausedApiPrefixesEnvValue();
// Any database read fails the test instead of reaching a real server.
Reflect.set(globalThis, "prisma", new Proxy({}, { get: (_, key) => { throw new Error(`prisma.${String(key)} used`); } }));

const TRAINING = /\b(courses?|pathways?|credits?|enrol\w*|certs?|certificates?|catalog\w*|learners?)\b/i;
const text = (html: string) => html.replace(/<[^>]+>/g, " ");
const noop = () => {};
const router = { back: noop, forward: noop, refresh: noop, push: noop, replace: noop, prefetch: noop } as unknown as AppRouterInstance;

test("the public For trainees page describes events and funding, with no course numbers", async () => {
  const { default: Page } = await import("../../src/app/for-trainees/page");
  const html = text(renderToStaticMarkup(await Page()));
  assert.doesNotMatch(html, TRAINING);
  assert.match(html, /EQUIP funding/);
  assert.match(html, /Request access/);
});

test("the Users table has no credit, enrolment or certificate columns", async () => {
  const { UsersTableClient } = await import("../../src/components/admin/UsersTableClient");
  const user = {
    id: "u1", name: "Test User", email: "t@example.com", role: "trainee", isActive: true, credits: 200,
    lastLoginAt: null, createdAt: new Date(0), _count: { enrollments: 3, certificates: 1 },
  };
  const Table = UsersTableClient as unknown as React.ComponentType<Record<string, unknown>>;
  const html = text(
    renderToStaticMarkup(
      <AppRouterContext.Provider value={router}>
        <Table users={[user]} groups={[]} currentUserId="me" />
      </AppRouterContext.Provider>,
    ),
  );
  assert.match(html, /Test User/);
  assert.doesNotMatch(html, TRAINING);
});
