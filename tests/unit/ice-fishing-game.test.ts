import assert from "node:assert/strict";
import test from "node:test";
import {
  ANCIENT_IDS, BUCKET_SIZE, DECOR, INGREDIENTS, LURE_BATCH, MARKET_IDS, PRESET_LURES, SIGHT_GAP_MS, SPECIES, TRIP_SECONDS,
  apply, capacity, catchCount, fromStored, fuelPrice, hookChance, isPlant, lureEffects, newPlayer, parseAction, pickAncient, pickSpecies, priceAt, recipeKey,
  type Player, type Result,
} from "../../src/lib/ice-fishing/game";

const T = Date.UTC(2026, 10, 30, 15, 0, 0);
const P = (extra: Partial<Player> = {}): Player => ({ ...newPlayer(), ...extra });
function ok(r: Result): Player { assert.ok(r.ok, r.ok ? "" : r.reason); return (r as Extract<Result, { ok: true }>).player; }

test("market prices are shared, move by the minute and stay in range; fuel is priced too", () => {
  assert.equal(priceAt("lobster", T), priceAt("lobster", T + 59_000));
  for (const id of MARKET_IDS) for (let m = 0; m < 3000; m += 11) {
    const p = priceAt(id, T + m * 60_000);
    assert.ok(p >= SPECIES[id].min && p <= SPECIES[id].max, `${id} ${p}`);
  }
  assert.equal(SPECIES.lobster.max, 2000, "a lobster tops out at $20");
  assert.equal(SPECIES.crab.max, 1500, "a crab tops out at $15");
  assert.equal(priceAt("jellyfish", T), -100);
  const perch = Array.from({ length: 2000 }, (_, m) => priceAt("perch", T + m * 60_000));
  const mean = perch.reduce((a, b) => a + b, 0) / perch.length;
  assert.ok(mean > 85 && mean < 115, `a perch is about $1 (${mean})`);
  for (let m = 0; m < 2000; m += 17) { const f = fuelPrice(T + m * 60_000); assert.ok(f >= 150 && f <= 300); }
  assert.ok(!MARKET_IDS.includes("diver") && ANCIENT_IDS.every((a) => !MARKET_IDS.includes(a)), "divers and ancients are never sold");
});

test("bite odds start at 50% and move with the species, the shack and the lure on the line", () => {
  assert.equal(hookChance("walleye", 1), 0.5);
  assert.ok(hookChance("trout", 1) < 0.5 && hookChance("perch", 1) > 0.5);
  assert.ok(Math.abs(hookChance("walleye", 1, "spoon") - 0.56) < 1e-9, "a silver spoon adds 6% for fish");
  assert.equal(hookChance("seaweed", 1, "spoon"), hookChance("seaweed", 1), "plants don't care about lures");
  assert.ok(hookChance("perch", 4, recipeKey(["garlic", "fisheyes", "gummy"])) <= 0.9, "capped at 90%");
  const rare = (shack: number) => Array.from({ length: 2000 }, (_, i) => pickSpecies(shack, (i + 0.5) / 2000)).filter((s) => SPECIES[s].rare).length;
  assert.ok(rare(4) > rare(1), "a better shack draws more rare catches");
  assert.ok(Array.from({ length: 500 }, (_, i) => pickSpecies(1, i / 500)).every((s) => !SPECIES[s].ancient), "ancients never arrive as ordinary spawns");
  assert.ok(ANCIENT_IDS.includes(pickAncient(0.5)));
});

test("buckets hold ten each; jellyfish sting for $1; a diver brings the police and bail takes everything", () => {
  let p = P();
  for (let i = 0; i < BUCKET_SIZE; i++) p = ok(apply(p, { type: "catch", species: "perch" }, T + i * 1000));
  assert.deepEqual(apply(p, { type: "catch", species: "cod" }, T + 20_000), { ok: false, reason: "The buckets are full. Ship them first." });
  const bigger = ok(apply({ ...p, balance: 5000 }, { type: "upgrade", kind: "buckets" }, T + 21_000));
  assert.equal(capacity(bigger), 20);
  assert.ok(apply(bigger, { type: "catch", species: "cod" }, T + 22_000).ok);
  const stung = ok(apply(p, { type: "catch", species: "jellyfish" }, T + 30_000));
  assert.equal(stung.balance, -100);
  assert.equal(stung.bucket.length, 10);
  const r = apply({ ...p, balance: 12_345 }, { type: "catch", species: "diver" }, T + 40_000);
  assert.ok(r.ok && r.bail === 12_345 && r.player.balance === 0 && r.player.busts === 1);
  assert.deepEqual(apply(p, { type: "catch", species: "coelacanth" }, T + 50_000), { ok: false, reason: "That one is protected. Photograph it instead." });
  assert.equal(catchCount(stung.caught), 10);
});

test("a trip carries one bucket without a trailer, burns a can of fuel, and buys fuel at the dock when you're out", () => {
  const full = P({ buckets: 2, bucket: [...Array(10).fill("perch"), ...Array(5).fill("lobster")] });
  const r = apply(full, { type: "ship" }, T);
  assert.ok(r.ok && r.sale);
  assert.equal(r.sale.lines.reduce((n, l) => n + l.count, 0), 10, "rack only: one bucket a trip");
  assert.equal(r.player.bucket.length, 5);
  assert.equal(r.player.fuel, 2);
  assert.equal(r.sale.total, 10 * priceAt("perch", T));
  assert.equal(r.player.tripUntil, T + TRIP_SECONDS[0] * 1000);
  assert.deepEqual(apply(r.player, { type: "ship" }, T + 1000), { ok: false, reason: "The snowmobile is still out." });
  const trailer = apply({ ...full, trailer: 1, fuel: 0 }, { type: "ship" }, T);
  assert.ok(trailer.ok && trailer.sale);
  assert.equal(trailer.player.bucket.length, 0, "a small trailer takes two buckets");
  assert.equal(trailer.sale.fuel, fuelPrice(T));
  assert.equal(trailer.sale.total, trailer.sale.gross - fuelPrice(T));
  assert.equal(trailer.player.earned, trailer.sale.gross, "fuel is a cost, not lost earnings");
  assert.deepEqual(apply(P(), { type: "ship" }, T), { ok: false, reason: "The buckets are empty." });
});

test("lost lures come off the special stack first, then the tackle box, then cost $1 — or are free if you're broke", () => {
  let p = P({ lures: 1, tackle: { spoon: 1 }, equipped: "spoon", balance: 150 });
  p = ok(apply(p, { type: "lose_lure" }, T));
  assert.deepEqual([p.tackle.spoon, p.equipped, p.lures], [undefined, null, 1]);
  p = ok(apply(p, { type: "lose_lure" }, T));
  assert.equal(p.lures, 0);
  p = ok(apply(p, { type: "lose_lure" }, T));
  assert.equal(p.balance, 50, "an empty box means a new lure costs $1");
  p = ok(apply(p, { type: "lose_lure" }, T));
  assert.equal(p.balance, 50, "the bait shop spots a broke angler one");
});

test("the shop sells packs at their prices and nothing else", () => {
  const rich = P({ balance: 10_000 });
  assert.equal(ok(apply(rich, { type: "buy", item: "lures", qty: 10 }, T)).balance, 10_000 - 700);
  assert.equal(ok(apply(rich, { type: "buy", item: "fuel", qty: 5 }, T)).fuel, 8);
  assert.equal(ok(apply(rich, { type: "buy", item: "fuel", qty: 5 }, T)).balance, 10_000 - 5 * fuelPrice(T));
  assert.equal(ok(apply(rich, { type: "buy", item: "glow", qty: LURE_BATCH }, T)).tackle.glow, 5);
  assert.equal(ok(apply(rich, { type: "buy", item: "garlic", qty: 5 }, T)).pantry.garlic, 5);
  assert.deepEqual(apply(rich, { type: "buy", item: "lures", qty: 3 }, T), { ok: false, reason: "That pack isn't sold." });
  assert.deepEqual(apply(P({ balance: 10 }), { type: "buy", item: "rattle", qty: 5 }, T), { ok: false, reason: "Not enough BHN credit yet." });
  assert.equal(PRESET_LURES.rattle.price, 800);
});

test("the lure lab turns two or three ingredients into five lures, with combos that help or backfire", () => {
  const stocked = P({ pantry: { garlic: 1, spam: 1, soap: 1, marshmallow: 1 } });
  const made = ok(apply(stocked, { type: "craft", recipe: ["spam", "garlic"] }, T));
  const key = recipeKey(["garlic", "spam"]);
  assert.equal(made.tackle[key], LURE_BATCH);
  assert.equal(made.equipped, key, "a fresh batch goes straight on the line");
  assert.deepEqual([made.pantry.garlic, made.pantry.spam], [0, 0]);
  const fx = lureEffects(key);
  assert.deepEqual(fx.combos, ["Stinkbait"]);
  assert.equal(fx.bottom, INGREDIENTS.spam.fx.bottom! + 4);
  assert.ok(lureEffects(recipeKey(["soap", "marshmallow"])).fish < 0, "soapy sweets put fish off");
  assert.deepEqual(apply(made, { type: "craft", recipe: ["garlic", "soap"] }, T), { ok: false, reason: "You're out of garlic." });
  assert.equal(apply(stocked, { type: "craft", recipe: ["garlic"] }, T).ok, false);
  assert.equal(ok(apply(made, { type: "equip", lure: null }, T)).equipped, null);
  assert.equal(apply(made, { type: "equip", lure: "rattle" }, T).ok, false, "can't use lures you don't have");
});

test("gear, things on the ice and ancient photos all cost or pay what they say", () => {
  const rich = P({ balance: 100_000 });
  assert.equal(ok(apply(rich, { type: "upgrade", kind: "trailer" }, T)).trailer, 1);
  assert.equal(ok(apply(rich, { type: "upgrade", kind: "hooks" }, T)).hooks, 2);
  assert.equal(apply({ ...rich, hooks: 2 }, { type: "upgrade", kind: "hooks" }, T).ok, false);
  const snowman = ok(apply(rich, { type: "decor", item: "snowman" }, T));
  assert.deepEqual([snowman.decor.snowman, snowman.balance], [1, 100_000 - DECOR.snowman.levels[0].cost]);
  assert.equal(apply({ ...rich, decor: { igloo: 2 } }, { type: "decor", item: "igloo" }, T).ok, false, "an igloo village is as grand as it gets");
  const photo = apply(P(), { type: "sight", species: "megalodon" }, T);
  assert.ok(photo.ok && photo.grant === SPECIES.megalodon.ancient!.reward && photo.player.sightings.megalodon === 1);
  assert.equal(apply(photo.player, { type: "sight", species: "trilobite" }, T + SIGHT_GAP_MS - 1).ok, false);
  assert.equal(apply(P(), { type: "sight", species: "perch" }, T).ok, false);
});

test("Plants only keeps animals in the water, but jellyfish and divers still find you", () => {
  const veg = ok(apply(P(), { type: "diet", plantsOnly: true }, T));
  assert.equal(apply(veg, { type: "catch", species: "perch" }, T).ok, false);
  assert.ok(apply(veg, { type: "catch", species: "nori" }, T).ok);
  assert.ok(apply(veg, { type: "catch", species: "jellyfish" }, T).ok);
  assert.ok(apply(veg, { type: "catch", species: "diver" }, T).ok);
  const plants = (on: boolean) => Array.from({ length: 1000 }, (_, i) => pickSpecies(1, (i + 0.5) / 1000, on)).filter(isPlant).length;
  assert.ok(plants(true) > plants(false) * 2);
});

test("only known actions parse, and stored records are cleaned before use", () => {
  assert.deepEqual(parseAction({ type: "buy", item: "spam", qty: 1 }), { type: "buy", item: "spam", qty: 1 });
  assert.equal(parseAction({ type: "buy", item: "dynamite", qty: 1 }), null);
  assert.equal(parseAction({ type: "craft", recipe: ["garlic", "uranium"] }), null);
  assert.equal(parseAction({ type: "equip", lure: "c:garlic" }), null, "a recipe needs two ingredients");
  assert.equal(parseAction({ type: "decor", item: "pyramid" }), null);
  const p = fromStored({
    balanceCents: 5, earnedCents: 5, bestHaulCents: 0, deliveries: 0, holes: 9, snowmobile: 0, shack: 2, tripUntil: null, lastCatchAt: null,
    caught: { perch: 3, shark: 9 }, bucket: ["perch", "diver", ...Array(30).fill("cod")], buckets: 2, trailer: 7, hooks: 0,
    tackle: { spoon: 2, "c:garlic+spam": 3, "c:spam+garlic": 1, laser: 4 }, equipped: "laser", pantry: { garlic: 2, plutonium: 1 },
    decor: { snowman: 9, pyramid: 1 }, sightings: { megalodon: 1, perch: 4 },
  });
  assert.deepEqual(p.caught, { perch: 3 });
  assert.equal(p.bucket.length, 20, "two buckets hold twenty");
  assert.ok(!p.bucket.includes("diver"));
  assert.deepEqual([p.holes, p.snowmobile, p.trailer, p.hooks], [4, 1, 2, 1]);
  assert.deepEqual(p.tackle, { spoon: 2, "c:garlic+spam": 3 });
  assert.equal(p.equipped, null);
  assert.deepEqual(p.pantry, { garlic: 2 });
  assert.deepEqual(p.decor, { snowman: 3 });
  assert.deepEqual(p.sightings, { megalodon: 1 });
  assert.deepEqual([p.lures, p.fuel], [5, 3], "older records get the starter tackle");
});
