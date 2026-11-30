/**
 * Ice-fishing game on the staff home page: species, the shared seafood market,
 * upgrades, and the one reducer both the API route and the browser use.
 *
 * Money is game money in cents ("BHN credit" on screen). It never touches
 * User.credits, the real ENGAGE training-credit balance.
 *
 * The market is simulated: there is no free live seafood exchange (Urner
 * Barry and Undercurrent News are paid and weekly), so prices are a
 * deterministic walk over the minute. Every browser and the server compute
 * the same price for the same minute without storing anything.
 */

export type SpeciesId = "perch" | "walleye" | "pike" | "trout" | "crab" | "lobster" | "jellyfish" | "seaweed" | "sealettuce" | "seagrapes";
export type Kind = "fish" | "bottom" | "jelly" | "plant";

export interface Species {
  name: string;
  kind: Kind;
  /** Price range in cents; jellyfish is a fixed −$1 sting. */
  min: number;
  max: number;
  /** Relative spawn weight before the shack's rare-catch boost. */
  weight: number;
  rare?: boolean;
  /** Added to the hook chance: positive = easy, negative = wary. Plants don't swim off, so they snag easily. */
  wary: number;
  color: string;
  /** Plants that grow on the lake bed (the rest drift). */
  anchored?: boolean;
}

export const SPECIES: Record<SpeciesId, Species> = {
  perch:     { name: "Perch",      kind: "fish",   min: 70,   max: 130,  weight: 45, wary: 0.05,  color: "#c2ac5c" },
  walleye:   { name: "Walleye",    kind: "fish",   min: 150,  max: 350,  weight: 16, wary: 0,     color: "#b9a66e" },
  pike:      { name: "Pike",       kind: "fish",   min: 250,  max: 550,  weight: 8,  wary: -0.05, color: "#6d8a4c" },
  trout:     { name: "Lake trout", kind: "fish",   min: 400,  max: 800,  weight: 4,  wary: -0.12, color: "#8d9aa6", rare: true },
  crab:      { name: "Crab",       kind: "bottom", min: 500,  max: 1500, weight: 3,  wary: -0.05, color: "#cf4b2f", rare: true },
  lobster:   { name: "Lobster",    kind: "bottom", min: 800,  max: 2000, weight: 1.2, wary: -0.1, color: "#b23a2a", rare: true },
  jellyfish: { name: "Jellyfish",  kind: "jelly",  min: -100, max: -100, weight: 10, wary: 0,     color: "#e796d8" },
  // Sea vegetables, for everyone and for the team's vegetarians.
  seaweed:    { name: "Seaweed",     kind: "plant", min: 100, max: 300,  weight: 7, wary: 0.25, color: "#4f8a3c", anchored: true },
  sealettuce: { name: "Sea lettuce", kind: "plant", min: 50,  max: 150,  weight: 6, wary: 0.25, color: "#8fd16a" },
  seagrapes:  { name: "Sea grapes",  kind: "plant", min: 400, max: 1200, weight: 2, wary: 0.15, color: "#5fb85a", anchored: true, rare: true },
};
export const SPECIES_IDS = Object.keys(SPECIES) as SpeciesId[];
export const isSpecies = (v: unknown): v is SpeciesId => typeof v === "string" && v in SPECIES;
export const isPlant = (s: SpeciesId) => SPECIES[s].kind === "plant";
/** With Plants only on, plants grow this many times as often. */
const PLANTS_ONLY_BOOST = 6;

export const BUCKET_CAPACITY = 10;
/** Fastest the server accepts two catches from one player. */
export const CATCH_GAP_MS = 250;

export type UpgradeKind = "holes" | "snowmobile" | "shack";
export const UPGRADES: Record<UpgradeKind, { label: string; max: number; costs: number[] }> = {
  holes:      { label: "Holes",      max: 4, costs: [1000, 3000, 8000] },
  snowmobile: { label: "Snowmobile", max: 4, costs: [1500, 5000, 12000] },
  shack:      { label: "Shack",      max: 4, costs: [2000, 6000, 15000] },
};
export const isUpgrade = (v: unknown): v is UpgradeKind => typeof v === "string" && v in UPGRADES;
/** Round trip to market, by snowmobile level. */
export const TRIP_SECONDS = [40, 25, 15, 8];
export const SHACKS = [
  { name: "Shanty",          hook: 0,    rare: 1 },
  { name: "Insulated shack", hook: 0.05, rare: 1.3 },
  { name: "Heated cabin",    hook: 0.1,  rare: 1.7 },
  { name: "Lakeside lodge",  hook: 0.15, rare: 2.2 },
];

export interface Player {
  balance: number;
  earned: number;
  bestHaul: number;
  deliveries: number;
  caught: Partial<Record<SpeciesId, number>>;
  bucket: SpeciesId[];
  holes: number;
  snowmobile: number;
  shack: number;
  tripUntil: number | null;
  lastCatchAt: number | null;
  /** Vegetarian play: only sea vegetables come up; fish, crabs and lobsters are left alone. */
  plantsOnly: boolean;
}

export const newPlayer = (): Player => ({
  balance: 0, earned: 0, bestHaul: 0, deliveries: 0, caught: {}, bucket: [],
  holes: 1, snowmobile: 1, shack: 1, tripUntil: null, lastCatchAt: null, plantsOnly: false,
});

// ── Market ────────────────────────────────────────────────────────
/** Integer hash → [0, 1). Integer maths so every JS engine agrees to the cent. */
function hash01(n: number): number {
  let h = (n | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function noise(seed: number, x: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  const a = hash01(i * 31 + seed * 1000003), b = hash01((i + 1) * 31 + seed * 1000003);
  return a + (b - a) * u;
}
const SEED: Record<SpeciesId, number> = { perch: 1, walleye: 2, pike: 3, trout: 4, crab: 5, lobster: 6, jellyfish: 7, seaweed: 8, sealettuce: 9, seagrapes: 10 };

/** Price in cents for the minute containing `ms`: a slow drift over ~an hour plus a faster wobble. */
export function priceAt(species: SpeciesId, ms: number): number {
  const s = SPECIES[species];
  if (s.min === s.max) return s.min;
  const minute = Math.floor(ms / 60_000);
  const v = 0.8 * noise(SEED[species], minute / 150) + 0.2 * noise(SEED[species] + 20, minute / 12);
  const spread = Math.min(1, Math.max(0, 0.5 + (v - 0.5) * 1.5));
  return Math.round(s.min + (s.max - s.min) * spread);
}
/** Last `points` minutes of prices, oldest first, for a sparkline. */
export const priceHistory = (species: SpeciesId, ms: number, points = 60) =>
  Array.from({ length: points }, (_, i) => priceAt(species, ms - (points - 1 - i) * 60_000));
/** Change over the last 30 minutes, as a fraction. */
export function priceChange(species: SpeciesId, ms: number): number {
  const before = priceAt(species, ms - 30 * 60_000);
  return before === 0 ? 0 : (priceAt(species, ms) - before) / Math.abs(before);
}

// ── Odds ──────────────────────────────────────────────────────────
/** The base 50% bite-and-hook chance, shifted by how wary the species is and the shack's gear. */
export const hookChance = (species: SpeciesId, shack: number) =>
  Math.min(0.85, Math.max(0.15, 0.5 + SPECIES[species].wary + (SHACKS[shack - 1]?.hook ?? 0)));
/** Spawn weights; a better shack draws more of the rare catches, and Plants only grows more plants. */
export function spawnWeights(shack: number, plantsOnly = false): [SpeciesId, number][] {
  const boost = SHACKS[shack - 1]?.rare ?? 1;
  return SPECIES_IDS.map((id) => [id, SPECIES[id].weight * (SPECIES[id].rare ? boost : 1) * (plantsOnly && isPlant(id) ? PLANTS_ONLY_BOOST : 1)]);
}
export function pickSpecies(shack: number, roll = Math.random(), plantsOnly = false): SpeciesId {
  const weights = spawnWeights(shack, plantsOnly);
  let r = roll * weights.reduce((sum, [, w]) => sum + w, 0);
  for (const [id, w] of weights) { r -= w; if (r < 0) return id; }
  return "perch";
}
export const upgradeCost = (p: Player, kind: UpgradeKind): number | null =>
  p[kind] >= UPGRADES[kind].max ? null : UPGRADES[kind].costs[p[kind] - 1];
/** Everything brought up and kept: fish, shellfish and sea vegetables (jellyfish only sting). */
export const catchCount = (caught: Player["caught"]) =>
  SPECIES_IDS.reduce((n, id) => n + (id === "jellyfish" ? 0 : caught[id] ?? 0), 0);

// ── Rules ─────────────────────────────────────────────────────────
export type Action = { type: "catch"; species: SpeciesId } | { type: "ship" } | { type: "upgrade"; kind: UpgradeKind } | { type: "diet"; plantsOnly: boolean };
export interface Sale { total: number; lines: { species: SpeciesId; count: number; price: number }[] }
export type Result = { ok: true; player: Player; sale?: Sale } | { ok: false; reason: string };

export function parseAction(body: unknown): Action | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.type === "catch" && isSpecies(b.species)) return { type: "catch", species: b.species };
  if (b.type === "ship") return { type: "ship" };
  if (b.type === "upgrade" && isUpgrade(b.kind)) return { type: "upgrade", kind: b.kind };
  if (b.type === "diet" && typeof b.plantsOnly === "boolean") return { type: "diet", plantsOnly: b.plantsOnly };
  return null;
}

export function apply(p: Player, a: Action, now: number): Result {
  if (a.type === "diet") return { ok: true, player: { ...p, plantsOnly: a.plantsOnly } };
  if (a.type === "catch") {
    if (p.plantsOnly && !isPlant(a.species) && a.species !== "jellyfish") return { ok: false, reason: "Plants only is on, so that one stays in the water." };
    if (p.lastCatchAt !== null && now - p.lastCatchAt < CATCH_GAP_MS) return { ok: false, reason: "Catches are coming in too fast." };
    const caught = { ...p.caught, [a.species]: (p.caught[a.species] ?? 0) + 1 };
    if (a.species === "jellyfish") return { ok: true, player: { ...p, caught, balance: p.balance - 100, earned: p.earned - 100, lastCatchAt: now } };
    if (p.bucket.length >= BUCKET_CAPACITY) return { ok: false, reason: "The bucket is full. Ship it first." };
    return { ok: true, player: { ...p, caught, bucket: [...p.bucket, a.species], lastCatchAt: now } };
  }
  if (a.type === "ship") {
    if (!p.bucket.length) return { ok: false, reason: "The bucket is empty." };
    if (p.tripUntil !== null && now < p.tripUntil) return { ok: false, reason: "The snowmobile is still out." };
    const counts = new Map<SpeciesId, number>();
    for (const s of p.bucket) counts.set(s, (counts.get(s) ?? 0) + 1);
    const lines = [...counts].map(([species, count]) => ({ species, count, price: priceAt(species, now) }));
    const total = lines.reduce((sum, l) => sum + l.count * l.price, 0);
    return {
      ok: true,
      sale: { total, lines },
      player: {
        ...p, bucket: [], balance: p.balance + total, earned: p.earned + total,
        bestHaul: Math.max(p.bestHaul, total), deliveries: p.deliveries + 1,
        tripUntil: now + TRIP_SECONDS[p.snowmobile - 1] * 1000,
      },
    };
  }
  const cost = upgradeCost(p, a.kind);
  if (cost === null) return { ok: false, reason: `${UPGRADES[a.kind].label} is already at the top level.` };
  if (p.balance < cost) return { ok: false, reason: "Not enough BHN credit yet." };
  return { ok: true, player: { ...p, balance: p.balance - cost, [a.kind]: p[a.kind] + 1 } };
}

/** Rebuild a Player from stored columns, dropping anything malformed in the JSON fields. */
export function fromStored(row: {
  balanceCents: number; earnedCents: number; bestHaulCents: number; deliveries: number;
  caught: unknown; bucket: unknown; holes: number; snowmobile: number; shack: number;
  tripUntil: Date | null; lastCatchAt: Date | null; plantsOnly?: boolean;
}): Player {
  const caught: Player["caught"] = {};
  if (row.caught && typeof row.caught === "object") {
    for (const [k, v] of Object.entries(row.caught as Record<string, unknown>)) if (isSpecies(k) && typeof v === "number" && v > 0) caught[k] = Math.floor(v);
  }
  const bucket = Array.isArray(row.bucket) ? row.bucket.filter((s): s is SpeciesId => isSpecies(s) && s !== "jellyfish").slice(0, BUCKET_CAPACITY) : [];
  const level = (n: number, max: number) => Math.min(max, Math.max(1, Math.floor(n) || 1));
  return {
    balance: row.balanceCents, earned: row.earnedCents, bestHaul: row.bestHaulCents, deliveries: row.deliveries,
    caught, bucket,
    holes: level(row.holes, UPGRADES.holes.max), snowmobile: level(row.snowmobile, UPGRADES.snowmobile.max), shack: level(row.shack, UPGRADES.shack.max),
    tripUntil: row.tripUntil ? row.tripUntil.getTime() : null, lastCatchAt: row.lastCatchAt ? row.lastCatchAt.getTime() : null,
    plantsOnly: row.plantsOnly === true,
  };
}
export const toStored = (p: Player) => ({
  balanceCents: p.balance, earnedCents: p.earned, bestHaulCents: p.bestHaul, deliveries: p.deliveries,
  caught: p.caught, bucket: p.bucket, holes: p.holes, snowmobile: p.snowmobile, shack: p.shack,
  tripUntil: p.tripUntil === null ? null : new Date(p.tripUntil),
  lastCatchAt: p.lastCatchAt === null ? null : new Date(p.lastCatchAt),
  plantsOnly: p.plantsOnly,
});

export const money = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
