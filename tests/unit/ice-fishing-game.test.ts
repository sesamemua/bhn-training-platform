import assert from "node:assert/strict";
import test from "node:test";
import {
  BUCKET_CAPACITY, SPECIES, SPECIES_IDS, TRIP_SECONDS, apply, catchCount, fromStored, hookChance, isPlant, newPlayer, parseAction, pickSpecies, priceAt, type Player,
} from "../../src/lib/ice-fishing/game";

const T = Date.UTC(2026, 10, 29, 15, 0, 0);
const withBucket = (bucket: Player["bucket"], extra: Partial<Player> = {}): Player => ({ ...newPlayer(), bucket, ...extra });

test("market prices are shared, change by the minute and stay inside each species' range", () => {
  assert.equal(priceAt("lobster", T), priceAt("lobster", T + 59_000 - (T % 60_000)), "same price all minute");
  for (const id of SPECIES_IDS) {
    for (let m = 0; m < 3000; m += 7) {
      const p = priceAt(id, T + m * 60_000);
      assert.ok(p >= SPECIES[id].min && p <= SPECIES[id].max, `${id} ${p}`);
    }
  }
  assert.equal(priceAt("jellyfish", T), -100);
  assert.ok(SPECIES.lobster.max === 2000 && SPECIES.crab.max === 1500, "lobster up to $20, crab up to $15");
  const perch = Array.from({ length: 2000 }, (_, m) => priceAt("perch", T + m * 60_000));
  const mean = perch.reduce((a, b) => a + b, 0) / perch.length;
  assert.ok(mean > 85 && mean < 115, `a perch averages about $1 (${mean})`);
  assert.ok(new Set(perch).size > 20, "the price actually moves");
});

test("hook odds start at 50%, shift by species and improve with the shack", () => {
  assert.equal(hookChance("walleye", 1), 0.5);
  assert.ok(hookChance("trout", 1) < 0.5 && hookChance("perch", 1) > 0.5);
  assert.ok(Math.abs(hookChance("walleye", 4) - 0.65) < 1e-9);
  const rare = (shack: number) => Array.from({ length: 1000 }, (_, i) => pickSpecies(shack, (i + 0.5) / 1000)).filter((s) => SPECIES[s].rare).length;
  assert.ok(rare(4) > rare(1), "a better shack draws more rare catches");
});

test("catches fill the bucket up to ten; jellyfish cost a dollar and never take a slot", () => {
  let p = newPlayer();
  for (let i = 0; i < BUCKET_CAPACITY; i++) {
    const r = apply(p, { type: "catch", species: "perch" }, T + i * 1000);
    assert.ok(r.ok); p = r.player;
  }
  assert.equal(p.bucket.length, 10);
  assert.equal(p.caught.perch, 10);
  const full = apply(p, { type: "catch", species: "lobster" }, T + 20_000);
  assert.deepEqual(full, { ok: false, reason: "The bucket is full. Ship it first." });
  const stung = apply(p, { type: "catch", species: "jellyfish" }, T + 20_000);
  assert.ok(stung.ok);
  assert.equal(stung.player.balance, -100);
  assert.equal(stung.player.bucket.length, 10);
  assert.equal(stung.player.caught.jellyfish, 1);
  assert.equal(apply(stung.player, { type: "catch", species: "jellyfish" }, T + 20_100).ok, false, "too fast to be real");
});

test("shipping sells the bucket at the market price, sends the snowmobile out, and waits for it", () => {
  const p = withBucket(["perch", "perch", "lobster"], { snowmobile: 2 });
  const r = apply(p, { type: "ship" }, T);
  assert.ok(r.ok && r.sale);
  const expected = 2 * priceAt("perch", T) + priceAt("lobster", T);
  assert.equal(r.sale.total, expected);
  assert.deepEqual(r.sale.lines.map((l) => [l.species, l.count]), [["perch", 2], ["lobster", 1]]);
  assert.equal(r.player.balance, expected);
  assert.equal(r.player.earned, expected);
  assert.equal(r.player.bestHaul, expected);
  assert.equal(r.player.deliveries, 1);
  assert.deepEqual(r.player.bucket, []);
  assert.equal(r.player.tripUntil, T + TRIP_SECONDS[1] * 1000);
  const again = apply({ ...r.player, bucket: ["perch"] }, { type: "ship" }, T + 5000);
  assert.deepEqual(again, { ok: false, reason: "The snowmobile is still out." });
  assert.ok(apply({ ...r.player, bucket: ["perch"] }, { type: "ship" }, T + TRIP_SECONDS[1] * 1000).ok, "back on time");
  assert.deepEqual(apply(newPlayer(), { type: "ship" }, T), { ok: false, reason: "The bucket is empty." });
});

test("upgrades cost game money, go up one level and stop at the top", () => {
  const rich = { ...newPlayer(), balance: 100_000 };
  const holes = apply(rich, { type: "upgrade", kind: "holes" }, T);
  assert.ok(holes.ok);
  assert.equal(holes.player.holes, 2);
  assert.equal(holes.player.balance, 100_000 - 1000);
  assert.deepEqual(apply({ ...newPlayer(), balance: 999 }, { type: "upgrade", kind: "holes" }, T), { ok: false, reason: "Not enough BHN credit yet." });
  assert.equal(apply({ ...rich, shack: 4 }, { type: "upgrade", kind: "shack" }, T).ok, false);
});

test("only known actions are accepted and stored rows are cleaned before use", () => {
  assert.deepEqual(parseAction({ type: "catch", species: "lobster" }), { type: "catch", species: "lobster" });
  assert.equal(parseAction({ type: "catch", species: "shark" }), null);
  assert.equal(parseAction({ type: "upgrade", kind: "boat" }), null);
  assert.equal(parseAction("ship"), null);
  const p = fromStored({
    balanceCents: 5, earnedCents: 5, bestHaulCents: 0, deliveries: 0,
    caught: { perch: 3, shark: 9, crab: -2 }, bucket: ["perch", "shark", "jellyfish", ...Array(20).fill("pike")],
    holes: 9, snowmobile: 0, shack: 2, tripUntil: null, lastCatchAt: new Date(T),
  });
  assert.deepEqual(p.caught, { perch: 3 });
  assert.equal(p.bucket.length, BUCKET_CAPACITY);
  assert.ok(!p.bucket.includes("jellyfish" as never));
  assert.equal(p.holes, 4);
  assert.equal(p.snowmobile, 1);
  assert.equal(p.lastCatchAt, T);
});

test("sea vegetables are catches for everyone, and Plants only keeps the animals in the water", () => {
  assert.deepEqual(SPECIES_IDS.filter(isPlant), ["seaweed", "sealettuce", "seagrapes"]);
  assert.ok(hookChance("seaweed", 1) > hookChance("perch", 1), "plants don't swim off");
  const everyone = apply(newPlayer(), { type: "catch", species: "seaweed" }, T);
  assert.ok(everyone.ok);
  assert.equal(catchCount(everyone.player.caught), 1);
  const on = apply(newPlayer(), { type: "diet", plantsOnly: true }, T);
  assert.ok(on.ok && on.player.plantsOnly);
  assert.deepEqual(apply(on.player, { type: "catch", species: "perch" }, T), { ok: false, reason: "Plants only is on, so that one stays in the water." });
  assert.equal(apply(on.player, { type: "catch", species: "lobster" }, T).ok, false);
  assert.ok(apply(on.player, { type: "catch", species: "sealettuce" }, T).ok);
  assert.ok(apply(on.player, { type: "catch", species: "jellyfish" }, T).ok, "a jellyfish can still sting");
  const plants = (plantsOnly: boolean) => Array.from({ length: 1000 }, (_, i) => pickSpecies(1, (i + 0.5) / 1000, plantsOnly)).filter(isPlant).length;
  assert.ok(plants(true) > plants(false) * 2, "Plants only grows far more plants");
  assert.deepEqual(parseAction({ type: "diet", plantsOnly: true }), { type: "diet", plantsOnly: true });
  assert.equal(parseAction({ type: "diet", plantsOnly: "yes" }), null);
  const stored = fromStored({ balanceCents: 0, earnedCents: 0, bestHaulCents: 0, deliveries: 0, caught: {}, bucket: ["seaweed"], holes: 1, snowmobile: 1, shack: 1, tripUntil: null, lastCatchAt: null, plantsOnly: true });
  assert.equal(stored.plantsOnly, true);
  assert.deepEqual(stored.bucket, ["seaweed"]);
});
