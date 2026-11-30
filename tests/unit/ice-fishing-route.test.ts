/* eslint-disable @typescript-eslint/no-explicit-any -- Route loaded with mocked modules. */
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as game from "../../src/lib/ice-fishing/game";

const require = createRequire(import.meta.url);
function load(path: string, mocks: Record<string, unknown>) {
  const code = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const exports: any = {};
  new Function("require", "exports", code)((id: string) => (id in mocks ? mocks[id] : require(id)), exports);
  return exports;
}

/** One in-memory IceFishingPlayer table; `conflicts` makes the next N version-checked writes lose a race. */
function fakeDb(conflicts = 0) {
  const rows = new Map<string, any>();
  const fresh = (userId: string) => ({
    id: `p-${userId}`, userId, balanceCents: 0, earnedCents: 0, bestHaulCents: 0, deliveries: 0, caught: {}, bucket: [],
    holes: 1, snowmobile: 1, shack: 1, tripUntil: null, lastCatchAt: null, plantsOnly: false, version: 0, user: { preferredName: null, name: `User ${userId}` },
  });
  const writes: any[] = [];
  return {
    rows, writes,
    prisma: {
      iceFishingPlayer: {
        upsert: async ({ where }: any) => { if (!rows.has(where.userId)) rows.set(where.userId, fresh(where.userId)); return { ...rows.get(where.userId) }; },
        findMany: async () => [...rows.values()].sort((a, b) => b.earnedCents - a.earnedCents),
        count: async ({ where }: any) => [...rows.values()].filter((r) => r.earnedCents > where.earnedCents.gt).length,
        updateMany: async ({ where, data }: any) => {
          writes.push({ where, data });
          const row = [...rows.values()].find((r) => r.id === where.id);
          if (conflicts > 0) { conflicts--; row.version++; return { count: 0 }; }
          if (!row || row.version !== where.version) return { count: 0 };
          Object.assign(row, data, { version: row.version + data.version.increment });
          return { count: 1 };
        },
      },
    },
  };
}
const response = { NextResponse: { json: (body: unknown, init?: { status?: number }) => ({ status: init?.status ?? 200, body }) } };
function route(session: unknown, db: ReturnType<typeof fakeDb>) {
  return load("src/app/api/ice-fishing/route.ts", {
    "next/server": response,
    "@/lib/auth": { requireSession: async () => { if (!session) throw new Error("no session"); return session; }, isStaff: (role: string) => ["instructor", "admin", "superadmin"].includes(role) },
    "@/lib/prisma": { prisma: db.prisma },
    "@/lib/ice-fishing/game": game,
  });
}
const staff = { user: { id: "u1", role: "admin" } };
const post = (body: unknown) => ({ json: async () => body }) as unknown as Request;

test("only signed-in staff can play", async () => {
  const db = fakeDb();
  assert.equal((await route(null, db).GET()).status, 401);
  assert.equal((await route({ user: { id: "t1", role: "trainee" } }, db).GET()).status, 401);
  const ok = await route(staff, db).GET();
  assert.equal(ok.status, 200);
  assert.equal(ok.body.player.holes, 1);
  assert.equal(ok.body.rank, 1);
});

test("a catch is saved with a version check and never touches real training credits", async () => {
  const db = fakeDb();
  const res = await route(staff, db).POST(post({ type: "catch", species: "perch" }));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.player.bucket, ["perch"]);
  assert.deepEqual(db.writes[0].where, { id: "p-u1", version: 0 });
  assert.ok(!("credits" in db.writes[0].data));
  assert.equal(db.rows.get("u1").version, 1);
});

test("a write that loses a race to another tab is re-read and retried", async () => {
  const db = fakeDb(1);
  const res = await route(staff, db).POST(post({ type: "catch", species: "walleye" }));
  assert.equal(res.status, 200);
  assert.equal(db.writes.length, 2);
  assert.deepEqual(db.rows.get("u1").bucket, ["walleye"]);
});

test("shipping sells at the server's market price and refreshes the team board", async () => {
  const db = fakeDb();
  const r = route(staff, db);
  await r.GET();
  Object.assign(db.rows.get("u1"), { bucket: ["perch", "lobster"] });
  const realNow = Date.now;
  const at = Date.UTC(2026, 10, 29, 16, 30, 10);
  Date.now = () => at;
  try {
    const res = await r.POST(post({ type: "ship" }));
    assert.equal(res.status, 200);
    const total = game.priceAt("perch", at) + game.priceAt("lobster", at);
    assert.equal(res.body.sale.total, total);
    assert.equal(db.rows.get("u1").balanceCents, total);
    assert.equal(res.body.board[0].you, true);
    assert.equal(res.body.board[0].earned, total);
  } finally { Date.now = realNow; }
});

test("bad requests and impossible moves are refused with the reason and the current record", async () => {
  const db = fakeDb();
  const r = route(staff, db);
  assert.equal((await r.POST(post({ type: "catch", species: "shark" }))).status, 400);
  assert.equal((await r.POST({ json: async () => { throw new Error("bad json"); } } as unknown as Request)).status, 400);
  await r.GET();
  Object.assign(db.rows.get("u1"), { bucket: Array(10).fill("perch") });
  const full = await r.POST(post({ type: "catch", species: "pike" }));
  assert.equal(full.status, 409);
  assert.equal(full.body.error, "The buckets are full. Ship them first.");
  assert.equal(full.body.player.bucket.length, 10);
  const broke = await r.POST(post({ type: "upgrade", kind: "snowmobile" }));
  assert.equal(broke.status, 409);
  assert.equal(broke.body.error, "Not enough BHN credit yet.");
});

test("Plants only is saved on the player's own record and the server holds them to it", async () => {
  const db = fakeDb();
  const r = route(staff, db);
  const on = await r.POST(post({ type: "diet", plantsOnly: true }));
  assert.equal(on.status, 200);
  assert.equal(db.rows.get("u1").plantsOnly, true);
  assert.ok(!("plantsOnly" in on.body.board[0]), "the team board never shows who plays plants only");
  const fish = await r.POST(post({ type: "catch", species: "perch" }));
  assert.equal(fish.status, 409);
  const kelp = await r.POST(post({ type: "catch", species: "seaweed" }));
  assert.equal(kelp.status, 200);
  assert.deepEqual(db.rows.get("u1").bucket, ["seaweed"]);
});

test("hooking a diver costs the whole balance in bail and the reply says how much", async () => {
  const db = fakeDb();
  const r = route(staff, db);
  await r.GET();
  Object.assign(db.rows.get("u1"), { balanceCents: 4321, earnedCents: 9000 });
  const res = await r.POST(post({ type: "catch", species: "diver" }));
  assert.equal(res.status, 200);
  assert.equal(res.body.bail, 4321);
  assert.equal(db.rows.get("u1").balanceCents, 0);
  assert.equal(db.rows.get("u1").busts, 1);
  assert.ok(Array.isArray(res.body.board), "the team board refreshes after a bust");
});
