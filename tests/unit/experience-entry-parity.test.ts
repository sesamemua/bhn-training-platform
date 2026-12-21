import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import ts from "typescript";
import { streams } from "@/lib/experience/applications";

test("hidden entry changes access only, never the applicant experience", async () => {
  const source = await readFile("src/app/apply/experience/[stream]/page.tsx", "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const require = createRequire(import.meta.url);
  let listed = false, admitted = false, verified = false;
  const mocks: Record<string, unknown> = {
    "next/headers": { cookies: async () => ({
      has: (key: string) => key === "entrance" && admitted,
      get: () => verified ? { value: "synthetic" } : undefined,
    }) },
    "@/lib/experience/intake": { testerCookie: "entrance", intake: async () => ({
      open: true, listed, testing: !listed, cycle: "new-round-7", expansion: false,
    }) },
    "@/lib/experience/mailbox": {
      mailboxCookie: () => "mail", ownerKey: () => "fixture",
      mailbox: async () => verified ? { scope: "applicant", email: "fixture@example.org" } : null,
    },
    "@/lib/prisma": { prisma: { experienceApplication: { findUnique: async () => null } } },
    "@/lib/experience/attestation": { vaultReady: () => false },
  };
  const page = {} as { default: (ctx: {params: Promise<{stream: string}>}) => Promise<ReactElement> };
  new Function("require", "exports", code)((id: string) => mocks[id] ?? require(id), page);
  for (const stream of streams) {
    const render = async () => renderToStaticMarkup(await page.default({params: Promise.resolve({stream})}));
    listed = admitted = verified = false;
    assert.match(await render(), /Applications are closed/);
    for (verified of [false, true]) {
      listed = false; admitted = true;
      const hidden = await render();
      listed = true; admitted = false;
      assert.equal(hidden === await render(), true, stream + " should render the same applicant page");
      assert.match(hidden, verified ? /Save draft/ : /Email my private link/);
      assert.doesNotMatch(hidden, /Staff testing|mark it as a test/);
    }
  }
});
