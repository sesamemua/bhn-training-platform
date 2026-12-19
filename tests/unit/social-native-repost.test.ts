import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { nativeSource } from "../../src/lib/social/native-source";

const link = "https://www.linkedin.com/posts/author_topic-share-7539341577857679360-cf57/";
const body = "Approved #text\n\nOriginal LinkedIn post: " + link;
const parent = "urn:li:share:7539341577857679360";
const origin = "https://portal.biohubnet.ca";

test("native source needs a single explicit share or UGC footer", () => {
  assert.deepEqual(nativeSource(body), { caption: "Approved #text", parent, href: link });
  assert.equal(nativeSource(body.replace(link, "https://linkedin.com/feed/update/urn:li:ugcPost:7539341577857679360/"))?.parent, parent.replace("share","ugcPost"));
  for (const invalid of [link, body.replace("-share-", "-activity-"), body.replace(".com/",".com.example/"), body + "\nnotes", body + "\n" + body])
    assert.equal(nativeSource(invalid), null);
});

const js = ts.transpileModule(readFileSync("src/app/api/admin/social/repost/route.ts","utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;

function fixture(code = 201) {
  const state = { admin: true, scope: "w_organization_social", calls: 0, checks: 0, audits: 0,
    row: { id: "one", body, stream: "linkedin", editVersion: 3, approvedById: "staff", approvedAt: new Date(),
      status: "approved", assetSpec: { sourceUrl: link }, assetUrl: null as string | null } };
  const db = {
    socialPost: {
      findUnique: async () => ({ ...state.row }),
      updateMany: async ({ data }: {data: object}) => {
        if (state.row.status !== "approved") return { count: 0 };
        Object.assign(state.row, data);
        return { count: 1 };
      },
      update: async ({ data }: {data: object}) => Object.assign(state.row, data),
    },
    auditLog: { create: async () => state.audits++ },
  };
  const mocks: Record<string, unknown> = {
    "@/lib/auth": { requireRole: async () => state.admin ? { user: { id: "staff" } } : null },
    "@/lib/prisma": { prisma: { ...db, $transaction: (fn: (tx: typeof db) => unknown) => fn(db) } },
    "@/lib/social/native-source": { nativeSource },
  };
  const route = {} as { POST(r: Request): Promise<Response>; GET(): Promise<Response> };
  const require = createRequire(import.meta.url);
  const env = { BHN_LINKEDIN_CLIENT_ID: "test", BHN_LINKEDIN_CLIENT_SECRET: "fixture", BHN_LINKEDIN_REPOST_TOKEN: "fake" };
  const payloads: Record<string, unknown>[] = [];
  const fakeFetch = async (url: string, opts: RequestInit) => {
    if (url === "https://www.linkedin.com/oauth/v2/introspectToken") {
      state.checks++;
      return Response.json({ client_id: "test", active: true, expires_at: Date.now()/1000+600, scope: state.scope });
    }
    state.calls++;
    if (url !== "https://api.linkedin.com/rest/posts" || !code) throw Error("Unconfirmed");
    payloads.push(JSON.parse(String(opts.body)));
    return new Response(null, { status: code, headers: { "x-restli-id": "urn:li:share:999" } });
  };
  new Function("require","exports","fetch","process",js)((id: string) => mocks[id] ?? require(id), route, fakeFetch, {env});
  const send = (extra = {}, site = origin) => route.POST(new Request(origin + "/api/admin/social/repost", {
    method: "POST", headers: { origin: site }, body: JSON.stringify({ id: "one", expectedVersion: 3, parent, action: "repost", ...extra }),
  }));
  return { state, send, route, payloads, env };
}

test("no posting from GET, foreign origins, stale approvals, unrelated links, media or insufficient scope", async () => {
  const {state,send,route,env} = fixture();
  state.admin = false;
  assert.equal((await route.GET()).status,403);
  assert.equal((await send()).status,403);
  state.admin = true;
  assert.equal((await send({}, "https://example.org")).status,403);
  assert.equal((await send({ expectedVersion: 4 })).status,409);
  assert.equal((await send({ parent: parent+"1" })).status,409);
  state.row.status = "draft";
  assert.equal((await send()).status,409);
  state.row.status = "approved";
  state.row.assetUrl = "graphic";
  assert.equal((await send()).status,409);
  state.row.assetUrl = null;
  assert.equal(state.checks,0);
  assert.deepEqual(await (await route.GET()).json(), {ready:true});
  state.scope = "w_member_social";
  assert.equal((await send()).status,503);
  env.BHN_LINKEDIN_REPOST_TOKEN = "";
  assert.deepEqual(await (await route.GET()).json(), {ready:false});
  assert.equal(state.calls,0);
});

test("atomic approved repost uses BioHubNet and the original parent, no duplicate or footer", async () => {
  const {state,send,payloads} = fixture();
  const responses = await Promise.all([send(),send()]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  assert.equal(state.calls,1);
  assert.equal(state.audits,1);
  assert.equal(state.row.status,"published");
  assert.equal(payloads[0].author,"urn:li:organization:102677155");
  assert.equal(payloads[0].commentary,"Approved \\#text");
  assert.deepEqual(payloads[0].reshareContext,{parent});
});

test("explicit refusal releases claim; ambiguous delivery stays locked", async () => {
  for (const code of [403,0,500,200]) {
    const {state,send} = fixture(code);
    assert.equal((await send()).status,502);
    assert.equal(state.row.status,code === 403 ? "approved" : "publishing");
    if (code !== 403) assert.equal((await send()).status,409);
    assert.equal(state.calls,1);
  }
});
