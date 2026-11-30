/**
 * Ice-fishing game on the staff home page: species, the shared seafood market,
 * supplies, upgrades, things to build on the ice, and the one reducer both the
 * API route and the browser use.
 *
 * Money is game money in cents ("BHN credit" on screen). It never touches
 * User.credits, the real ENGAGE training-credit balance.
 *
 * The market is simulated: there is no free live seafood exchange (Urner
 * Barry and Undercurrent News are paid and weekly), so prices are a
 * deterministic walk over the minute. Every browser and the server compute
 * the same price for the same minute without storing anything.
 */

export type SpeciesId =
  | "herring" | "perch" | "mackerel" | "walleye" | "pike" | "salmon" | "trout" | "cod" | "tuna" | "sturgeon"
  | "squid" | "octopus" | "shrimp" | "crab" | "lobster" | "flounder" | "urchin" | "jellyfish" | "diver"
  | "seaweed" | "sealettuce" | "seagrapes" | "nori" | "wakame" | "dulse" | "irishmoss"
  | "seaspaghetti" | "bladderwrack" | "hijiki" | "arame" | "agarweed" | "samphire"
  | "trilobite" | "horseshoecrab" | "ammonite" | "anomalocaris" | "coelacanth" | "dunkleosteus" | "plesiosaur" | "megalodon"
  | "orca";
/** fish swim; squid jet; bottom creatures walk or sit on the bed; plants drift in slowly from the side. */
export type Kind = "fish" | "squid" | "bottom" | "jelly" | "plant" | "diver";

export interface Species {
  name: string;
  kind: Kind;
  /** Price range in cents. Jellyfish is a fixed −$1 sting; the diver is never sold. */
  min: number;
  max: number;
  /** Relative spawn weight before the shack's rare-catch boost. */
  weight: number;
  /** Added to the hook chance: positive = easy, negative = wary. */
  wary: number;
  color: string;
  rare?: boolean;
  /** Swimming depth as a fraction of the water, top to bottom. Plants with no depth hug the bed. */
  depth?: [number, number];
  /** Arrives as a small school of this many. */
  school?: [number, number];
  /** Sits still on the bed (sea urchins). */
  anchored?: boolean;
  /** Prehistoric visitors: never hooked, photographed for a research grant (cents). `odds` weights which one shows up. */
  ancient?: { era: string; reward: number; odds: number };
  /** Hunts the other fish now and then; far too big to land. */
  predator?: boolean;
}

export const SPECIES: Record<SpeciesId, Species> = {
  herring:   { name: "Herring",     kind: "fish",   min: 40,   max: 90,   weight: 9,   wary: 0.08,  color: "#9fb3c4", depth: [0.06, 0.4], school: [3, 5] },
  perch:     { name: "Perch",       kind: "fish",   min: 70,   max: 130,  weight: 16,  wary: 0.05,  color: "#c2ac5c", depth: [0.08, 0.5] },
  mackerel:  { name: "Mackerel",    kind: "fish",   min: 80,   max: 200,  weight: 6,   wary: 0,     color: "#4f8fa3", depth: [0.08, 0.45], school: [2, 3] },
  walleye:   { name: "Walleye",     kind: "fish",   min: 150,  max: 350,  weight: 8,   wary: 0,     color: "#b9a66e", depth: [0.35, 0.8] },
  pike:      { name: "Pike",        kind: "fish",   min: 250,  max: 550,  weight: 5,   wary: -0.05, color: "#6d8a4c", depth: [0.12, 0.6] },
  salmon:    { name: "Salmon",      kind: "fish",   min: 400,  max: 900,  weight: 4,   wary: -0.06, color: "#b7a3a8", depth: [0.15, 0.6] },
  trout:     { name: "Lake trout",  kind: "fish",   min: 400,  max: 800,  weight: 3,   wary: -0.12, color: "#8d9aa6", depth: [0.45, 0.85], rare: true },
  cod:       { name: "Cod",         kind: "fish",   min: 300,  max: 700,  weight: 4,   wary: 0,     color: "#9c9566", depth: [0.5, 0.9] },
  tuna:      { name: "Tuna",        kind: "fish",   min: 1200, max: 3000, weight: 0.8, wary: -0.15, color: "#2f4f7a", depth: [0.3, 0.8], rare: true },
  sturgeon:  { name: "Sturgeon",    kind: "fish",   min: 2500, max: 6000, weight: 0.35, wary: -0.2, color: "#6f7a80", depth: [0.8, 0.95], rare: true },
  squid:     { name: "Squid",       kind: "squid",  min: 300,  max: 800,  weight: 4,   wary: -0.05, color: "#e6b3a3", depth: [0.3, 0.8] },
  octopus:   { name: "Octopus",     kind: "bottom", min: 600,  max: 1500, weight: 1.8, wary: -0.1,  color: "#c25b4a", rare: true },
  shrimp:    { name: "Shrimp",      kind: "bottom", min: 50,   max: 150,  weight: 5,   wary: 0.05,  color: "#f0a08a" },
  crab:      { name: "Crab",        kind: "bottom", min: 500,  max: 1500, weight: 3,   wary: -0.05, color: "#cf4b2f", rare: true },
  lobster:   { name: "Lobster",     kind: "bottom", min: 800,  max: 2000, weight: 1.2, wary: -0.1,  color: "#b23a2a", rare: true },
  flounder:  { name: "Flounder",    kind: "bottom", min: 300,  max: 700,  weight: 3,   wary: 0,     color: "#8b7355" },
  urchin:    { name: "Sea urchin",  kind: "bottom", min: 500,  max: 1200, weight: 1.8, wary: 0.1,   color: "#5b3f78", rare: true, anchored: true },
  jellyfish: { name: "Jellyfish",   kind: "jelly",  min: -100, max: -100, weight: 5,   wary: 0,     color: "#e796d8", depth: [0.1, 0.7] },
  // Hook the diver and the police come: bail costs everything you have.
  diver:     { name: "Diver",       kind: "diver",  min: 0,    max: 0,    weight: 0.5, wary: 0.2,   color: "#2b2f36", depth: [0.3, 0.7] },
  // Sea vegetables, for everyone and for the team's vegetarians. They drift in from the side, slower than a crab walks.
  seaweed:    { name: "Kelp",        kind: "plant", min: 100, max: 300,  weight: 5,   wary: 0.25, color: "#4f8a3c" },
  wakame:     { name: "Wakame",      kind: "plant", min: 120, max: 320,  weight: 3,   wary: 0.25, color: "#6b7a3a" },
  dulse:      { name: "Dulse",       kind: "plant", min: 200, max: 500,  weight: 2,   wary: 0.2,  color: "#8e3b4f" },
  irishmoss:  { name: "Irish moss",  kind: "plant", min: 100, max: 260,  weight: 2,   wary: 0.25, color: "#7a3a5a" },
  seagrapes:  { name: "Sea grapes",  kind: "plant", min: 400, max: 1200, weight: 1.5, wary: 0.15, color: "#5fb85a", rare: true },
  sealettuce: { name: "Sea lettuce", kind: "plant", min: 50,  max: 150,  weight: 4,   wary: 0.25, color: "#8fd16a", depth: [0.2, 0.7] },
  nori:       { name: "Nori",        kind: "plant", min: 150, max: 400,  weight: 3,   wary: 0.25, color: "#3e5a3a", depth: [0.15, 0.6] },
  seaspaghetti: { name: "Sea spaghetti", kind: "plant", min: 150, max: 350, weight: 2.5, wary: 0.25, color: "#7a6a2e", depth: [0.3, 0.7] },
  bladderwrack: { name: "Bladderwrack",  kind: "plant", min: 80,  max: 220, weight: 3,   wary: 0.25, color: "#6d6a2c" },
  hijiki:       { name: "Hijiki",        kind: "plant", min: 200, max: 500, weight: 2,   wary: 0.2,  color: "#3a3326" },
  arame:        { name: "Arame",         kind: "plant", min: 180, max: 420, weight: 2,   wary: 0.2,  color: "#5a4a26" },
  agarweed:     { name: "Agar weed",     kind: "plant", min: 250, max: 600, weight: 1.5, wary: 0.2,  color: "#a8334a" },
  samphire:     { name: "Samphire",      kind: "plant", min: 300, max: 700, weight: 1.5, wary: 0.2,  color: "#6aa84f", rare: true },
  // Ancient visitors: about one lake in five has one swimming through. Look, don't hook.
  trilobite:     { name: "Trilobite",     kind: "bottom", min: 0, max: 0, weight: 0, wary: 0, color: "#7a6a55", ancient: { era: "Cambrian seas, 520 million years ago", reward: 300, odds: 5 } },
  horseshoecrab: { name: "Horseshoe crab", kind: "bottom", min: 0, max: 0, weight: 0, wary: 0, color: "#6b5a3e", ancient: { era: "Barely changed in 450 million years", reward: 300, odds: 5 } },
  ammonite:      { name: "Ammonite",      kind: "squid",  min: 0, max: 0, weight: 0, wary: 0, color: "#c9a77a", depth: [0.3, 0.7], ancient: { era: "Coiled shells from 400 to 66 million years ago", reward: 400, odds: 4 } },
  anomalocaris:  { name: "Anomalocaris",  kind: "fish",   min: 0, max: 0, weight: 0, wary: 0, color: "#b0705a", depth: [0.2, 0.6], ancient: { era: "The Cambrian's top predator", reward: 600, odds: 3 } },
  coelacanth:    { name: "Coelacanth",    kind: "fish",   min: 0, max: 0, weight: 0, wary: 0, color: "#2f4a6b", depth: [0.6, 0.9], ancient: { era: "Thought extinct until 1938", reward: 1000, odds: 2 } },
  dunkleosteus:  { name: "Dunkleosteus",  kind: "fish",   min: 0, max: 0, weight: 0, wary: 0, color: "#5f6670", depth: [0.4, 0.8], ancient: { era: "Armoured giant of the Devonian", reward: 800, odds: 2 } },
  plesiosaur:    { name: "Plesiosaur",    kind: "fish",   min: 0, max: 0, weight: 0, wary: 0, color: "#5b7f7a", depth: [0.3, 0.7], ancient: { era: "Long-necked Jurassic sea reptile", reward: 1200, odds: 1.5 } },
  megalodon:     { name: "Megalodon",     kind: "fish",   min: 0, max: 0, weight: 0, wary: 0, color: "#6d7f8e", depth: [0.35, 0.75], ancient: { era: "The biggest shark that ever lived", reward: 1500, odds: 1 } },
  orca:          { name: "Orca",          kind: "fish",   min: 0, max: 0, weight: 0, wary: 0, color: "#1b1e22", depth: [0.25, 0.7], predator: true },
};
export const SPECIES_IDS = Object.keys(SPECIES) as SpeciesId[];
export const isSpecies = (v: unknown): v is SpeciesId => typeof v === "string" && v in SPECIES;
export const isPlant = (s: SpeciesId) => SPECIES[s].kind === "plant" && !SPECIES[s].ancient;
export const isAncient = (s: SpeciesId) => !!SPECIES[s].ancient;
export const ANCIENT_IDS = SPECIES_IDS.filter(isAncient);
/** Chance, each time it's checked, that an ancient creature swims into the open lake. */
export const ANCIENT_CHANCE = 0.2;
/** Fastest the server pays two sightings. */
export const SIGHT_GAP_MS = 10_000;
export function pickAncient(roll = Math.random()): SpeciesId {
  let r = roll * ANCIENT_IDS.reduce((sum, id) => sum + SPECIES[id].ancient!.odds, 0);
  for (const id of ANCIENT_IDS) { r -= SPECIES[id].ancient!.odds; if (r < 0) return id; }
  return ANCIENT_IDS[0];
}
/** Everything that can be sold (the market lists these). */
export const MARKET_IDS = SPECIES_IDS.filter((s) => s !== "diver" && s !== "jellyfish" && !isAncient(s) && !SPECIES[s].predator);
/** Swimmers that also live in the shallows the folded lake shows. */
export const inShallows = (s: SpeciesId) => !SPECIES[s].ancient && !SPECIES[s].predator && (SPECIES[s].kind === "fish" || SPECIES[s].kind === "jelly") && (SPECIES[s].depth?.[0] ?? 1) <= 0.2;
/** With Plants only on, plants drift in this many times as often. */
const PLANTS_ONLY_BOOST = 6;

export const BUCKET_SIZE = 10;
/** Fastest the server accepts two catches from one player. */
export const CATCH_GAP_MS = 250;

export type UpgradeKind = "holes" | "snowmobile" | "trailer" | "buckets" | "shack" | "hooks";
export const UPGRADES: Record<UpgradeKind, { label: string; min: number; max: number; costs: number[] }> = {
  holes:      { label: "Holes",       min: 1, max: 4, costs: [1000, 3000, 8000] },
  snowmobile: { label: "Snowmobile",  min: 1, max: 4, costs: [1500, 5000, 12000] },
  trailer:    { label: "Trailer",     min: 0, max: 2, costs: [4000, 12000] },
  buckets:    { label: "Buckets",     min: 1, max: 4, costs: [1500, 4000, 9000] },
  shack:      { label: "Shack",       min: 1, max: 4, costs: [2000, 6000, 15000] },
  hooks:      { label: "Double hook", min: 1, max: 2, costs: [2500] },
};
export const UPGRADE_KINDS = Object.keys(UPGRADES) as UpgradeKind[];
export const isUpgrade = (v: unknown): v is UpgradeKind => typeof v === "string" && v in UPGRADES;
/** Round trip to market, by snowmobile level. */
export const TRIP_SECONDS = [40, 25, 15, 8];
/** Buckets carried per trip: on the snowmobile's rack, then a small and a big trailer. */
export const TRAILER_CARRY = [1, 2, 4];
export const SHACKS = [
  { name: "Shanty",          hook: 0,    rare: 1 },
  { name: "Insulated shack", hook: 0.05, rare: 1.3 },
  { name: "Heated cabin",    hook: 0.1,  rare: 1.7 },
  { name: "Lakeside lodge",  hook: 0.15, rare: 2.2 },
];

/** Things to build on the ice. Just for fun: they cost money and make the lake yours. */
export type DecorId = "snowman" | "castle" | "igloo" | "rink" | "sculpture";
export const DECOR: Record<DecorId, { name: string; levels: { name: string; cost: number }[] }> = {
  snowman:   { name: "Snowman",       levels: [{ name: "Snowman", cost: 500 }, { name: "Dapper snowman", cost: 1500 }, { name: "Snow family", cost: 4000 }] },
  castle:    { name: "Snow castle",   levels: [{ name: "Snow fort", cost: 1000 }, { name: "Snow castle", cost: 3500 }, { name: "Ice palace", cost: 9000 }] },
  igloo:     { name: "Igloo",         levels: [{ name: "Igloo", cost: 1200 }, { name: "Igloo village", cost: 4000 }] },
  rink:      { name: "Hockey rink",   levels: [{ name: "Shovelled rink", cost: 2000 }, { name: "Rink with skaters", cost: 6000 }] },
  sculpture: { name: "Ice sculpture", levels: [{ name: "Ice swan", cost: 2500 }, { name: "Ice dragon", cost: 8000 }] },
};
export const DECOR_IDS = Object.keys(DECOR) as DecorId[];
export const isDecor = (v: unknown): v is DecorId => typeof v === "string" && v in DECOR;

/** Supplies: lures (lost when a fish steals one) and fuel (one can per trip). */
export type Supply = "lures" | "fuel";
/** A lost lure costs this once the tackle box is empty. Packs are cheaper. */
export const LURE_PRICE = 100;
export const LURE_PACKS: Record<number, number> = { 5: 400, 10: 700 };
export const FUEL_PACKS = [1, 5];

/**
 * The lure lab. Real anglers swear by some odd baits (SPAM, bar soap, marshmallows,
 * gummy worms, salted fish eyes for ice fishing); each ingredient adds bite chance
 * for fish, bottom dwellers or squid, and a few pairs work better together.
 */
export type IngredientId = "fisheyes" | "spam" | "marshmallow" | "gummy" | "soap" | "gum" | "catfood" | "bacon" | "garlic" | "glitter";
export interface Effects { fish: number; bottom: number; squid: number }
export const INGREDIENTS: Record<IngredientId, { name: string; price: number; fx: Partial<Effects>; note: string }> = {
  fisheyes:    { name: "Salted fish eyes", price: 60,  fx: { fish: 6, squid: 2 },   note: "An old ice-fishing trick" },
  spam:        { name: "SPAM",             price: 120, fx: { fish: 4, bottom: 6 }, note: "A record catfish was caught on it" },
  marshmallow: { name: "Marshmallow",      price: 30,  fx: { fish: 3 },            note: "Floats and lasts for days" },
  gummy:       { name: "Gummy worm",       price: 40,  fx: { fish: 4, squid: 3 },  note: "Wiggles like the real thing" },
  soap:        { name: "Bar soap",         price: 50,  fx: { bottom: 7, fish: 2 }, note: "A catfish classic, hard on the lake" },
  gum:         { name: "Chewing gum",      price: 20,  fx: { fish: 2, squid: 2 },  note: "Anglers say chew it first" },
  catfood:     { name: "Canned cat food",  price: 80,  fx: { bottom: 6, fish: 3 }, note: "The smellier the better" },
  bacon:       { name: "Bacon",            price: 100, fx: { bottom: 4, fish: 4 }, note: "Everything likes bacon" },
  garlic:      { name: "Garlic",           price: 30,  fx: { fish: 5 },            note: "Leaves a scent trail" },
  glitter:     { name: "Glitter",          price: 50,  fx: { squid: 6, fish: 3 },  note: "Flashes in dark water" },
};
export const INGREDIENT_IDS = Object.keys(INGREDIENTS) as IngredientId[];
export const isIngredient = (v: unknown): v is IngredientId => typeof v === "string" && v in INGREDIENTS;
export const COMBOS: { name: string; needs: IngredientId[]; fx: Partial<Effects> }[] = [
  { name: "Stinkbait",    needs: ["garlic", "spam"],        fx: { bottom: 4 } },
  { name: "Candy rig",    needs: ["marshmallow", "gummy"],  fx: { fish: 3 } },
  { name: "Sparkle eyes", needs: ["fisheyes", "glitter"],   fx: { squid: 4 } },
  { name: "Soapy sweets", needs: ["soap", "marshmallow"],   fx: { fish: -6, bottom: -6 } },
];
/** Ready-made lures, sold in packs of five. */
export type PresetLure = "spoon" | "glow" | "rattle";
export const PRESET_LURES: Record<PresetLure, { name: string; price: number; fx: Partial<Effects> }> = {
  spoon:  { name: "Silver spoon", price: 500, fx: { fish: 6 } },
  glow:   { name: "Glow jig",     price: 600, fx: { fish: 4, squid: 6 } },
  rattle: { name: "Rattle bait",  price: 800, fx: { fish: 8, bottom: 2 } },
};
export const isPreset = (v: unknown): v is PresetLure => typeof v === "string" && v in PRESET_LURES;
/** A crafted recipe or a ready-made pack makes this many lures. */
export const LURE_BATCH = 5;
export const recipeKey = (ids: IngredientId[]) => `c:${[...new Set(ids)].sort().join("+")}`;
/** A tackle key is a ready-made lure id or "c:" plus two or three different ingredients. */
export function recipeOf(key: string): IngredientId[] | null {
  if (!key.startsWith("c:")) return null;
  const ids = key.slice(2).split("+");
  return ids.length >= 2 && ids.length <= 3 && ids.every(isIngredient) && new Set(ids).size === ids.length && recipeKey(ids as IngredientId[]) === key ? ids as IngredientId[] : null;
}
const isLureKey = (key: string) => isPreset(key) || recipeOf(key) !== null;
/** What a lure adds to the bite chance (percentage points), and which combos it triggers. */
export function lureEffects(key: string | null): Effects & { combos: string[] } {
  const out = { fish: 0, bottom: 0, squid: 0, combos: [] as string[] };
  const add = (fx: Partial<Effects>) => { out.fish += fx.fish ?? 0; out.bottom += fx.bottom ?? 0; out.squid += fx.squid ?? 0; };
  if (!key) return out;
  if (isPreset(key)) { add(PRESET_LURES[key].fx); return out; }
  const ids = recipeOf(key);
  if (!ids) return out;
  ids.forEach((id) => add(INGREDIENTS[id].fx));
  for (const c of COMBOS) if (c.needs.every((n) => ids.includes(n))) { add(c.fx); out.combos.push(c.name); }
  return out;
}
export function lureName(key: string | null): string {
  if (!key) return "Plain jig";
  if (isPreset(key)) return PRESET_LURES[key].name;
  const fx = lureEffects(key);
  return fx.combos[0] ?? `${(recipeOf(key) ?? []).map((i) => INGREDIENTS[i].name.split(" ").pop()).join("-")} jig`;
}

export interface Player {
  balance: number;
  earned: number;
  bestHaul: number;
  deliveries: number;
  caught: Partial<Record<SpeciesId, number>>;
  bucket: SpeciesId[];
  holes: number;
  snowmobile: number;
  trailer: number;
  buckets: number;
  shack: number;
  hooks: number;
  lures: number;
  fuel: number;
  decor: Partial<Record<DecorId, number>>;
  busts: number;
  tripUntil: number | null;
  lastCatchAt: number | null;
  /** Vegetarian play: only sea vegetables come up; animals are left alone. */
  plantsOnly: boolean;
  /** Lure-lab ingredients on hand. */
  pantry: Partial<Record<IngredientId, number>>;
  /** Special lures on hand by key (ready-made ids or crafted recipes); plain jigs are `lures`. */
  tackle: Record<string, number>;
  /** The lure on the line; null = plain jig. */
  equipped: string | null;
  /** Ancient creatures photographed, by species. */
  sightings: Partial<Record<SpeciesId, number>>;
  lastSightAt: number | null;
}

export const newPlayer = (): Player => ({
  balance: 0, earned: 0, bestHaul: 0, deliveries: 0, caught: {}, bucket: [],
  holes: 1, snowmobile: 1, trailer: 0, buckets: 1, shack: 1, hooks: 1, lures: 5, fuel: 3, decor: {}, busts: 0,
  tripUntil: null, lastCatchAt: null, plantsOnly: false, pantry: {}, tackle: {}, equipped: null, sightings: {}, lastSightAt: null,
});
export const capacity = (p: Pick<Player, "buckets">) => p.buckets * BUCKET_SIZE;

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
/** A slow drift over a few hours plus a gentler wobble, as a 0–1 position in a price range. */
function walk(seed: number, ms: number): number {
  const minute = Math.floor(ms / 60_000);
  const v = 0.8 * noise(seed, minute / 150) + 0.2 * noise(seed + 20, minute / 12);
  return Math.min(1, Math.max(0, 0.5 + (v - 0.5) * 1.5));
}
const SEED = Object.fromEntries(SPECIES_IDS.map((id, i) => [id, i + 1])) as Record<SpeciesId, number>;
/** Price in cents for the minute containing `ms`. */
export function priceAt(species: SpeciesId, ms: number): number {
  const s = SPECIES[species];
  return s.min === s.max ? s.min : Math.round(s.min + (s.max - s.min) * walk(SEED[species], ms));
}
/** Fuel is a commodity too: $1.50–$3.00 a can. */
export const fuelPrice = (ms: number) => Math.round(150 + 150 * walk(99, ms));
/** Last `points` minutes of prices, oldest first. */
export const priceHistory = (species: SpeciesId, ms: number, points = 60) =>
  Array.from({ length: points }, (_, i) => priceAt(species, ms - (points - 1 - i) * 60_000));
/** Change over the last 30 minutes, as a fraction. */
export function priceChange(species: SpeciesId, ms: number): number {
  const before = priceAt(species, ms - 30 * 60_000);
  return before === 0 ? 0 : (priceAt(species, ms) - before) / Math.abs(before);
}

// ── Odds ──────────────────────────────────────────────────────────
/**
 * The base 50% bite-and-hook chance, shifted by how wary the species is, the shack's gear
 * and the lure on the line. Plants snag easily and don't care about lures.
 */
export function hookChance(species: SpeciesId, shack: number, lure: string | null = null) {
  const kind = SPECIES[species].kind, fx = lureEffects(lure);
  const bonus = kind === "fish" ? fx.fish : kind === "bottom" ? fx.bottom : kind === "squid" ? fx.squid : 0;
  return Math.min(0.9, Math.max(0.15, 0.5 + SPECIES[species].wary + (SHACKS[shack - 1]?.hook ?? 0) + bonus / 100));
}
/** Spawn weights; a better shack draws more of the rare catches, and Plants only brings more plants. */
export function spawnWeights(shack: number, plantsOnly = false): [SpeciesId, number][] {
  const boost = SHACKS[shack - 1]?.rare ?? 1;
  return SPECIES_IDS.map((id) => [id, SPECIES[id].weight * (SPECIES[id].rare ? boost : 1) * (plantsOnly && isPlant(id) ? PLANTS_ONLY_BOOST : 1)]);
}
export function pickSpecies(shack: number, roll = Math.random(), plantsOnly = false, allow: (s: SpeciesId) => boolean = () => true): SpeciesId {
  const weights = spawnWeights(shack, plantsOnly).filter(([id]) => allow(id));
  let r = roll * weights.reduce((sum, [, w]) => sum + w, 0);
  for (const [id, w] of weights) { r -= w; if (r < 0) return id; }
  return weights[0]?.[0] ?? "perch";
}
export const upgradeCost = (p: Player, kind: UpgradeKind): number | null =>
  p[kind] >= UPGRADES[kind].max ? null : UPGRADES[kind].costs[p[kind] - UPGRADES[kind].min];
export const decorCost = (p: Player, item: DecorId): number | null => DECOR[item].levels[p.decor[item] ?? 0]?.cost ?? null;
/** Everything brought up and kept: fish, shellfish and sea vegetables. */
export const catchCount = (caught: Player["caught"]) =>
  SPECIES_IDS.reduce((n, id) => n + (id === "jellyfish" || id === "diver" || isAncient(id) || SPECIES[id].predator ? 0 : caught[id] ?? 0), 0);

// ── Rules ─────────────────────────────────────────────────────────
export type Action =
  | { type: "catch"; species: SpeciesId }
  | { type: "lose_lure" }
  | { type: "ship" }
  | { type: "buy"; item: Supply | IngredientId | PresetLure; qty: number }
  | { type: "craft"; recipe: IngredientId[] }
  | { type: "equip"; lure: string | null }
  | { type: "sight"; species: SpeciesId }
  | { type: "upgrade"; kind: UpgradeKind }
  | { type: "decor"; item: DecorId }
  | { type: "diet"; plantsOnly: boolean };
export interface Sale { total: number; gross: number; fuel: number; lines: { species: SpeciesId; count: number; price: number }[] }
export type Result = { ok: true; player: Player; sale?: Sale; bail?: number; grant?: number } | { ok: false; reason: string };

export function parseAction(body: unknown): Action | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b.type === "catch" && isSpecies(b.species)) return { type: "catch", species: b.species };
  if (b.type === "lose_lure") return { type: "lose_lure" };
  if (b.type === "ship") return { type: "ship" };
  if (b.type === "buy" && (b.item === "lures" || b.item === "fuel" || isIngredient(b.item) || isPreset(b.item)) && typeof b.qty === "number") return { type: "buy", item: b.item, qty: b.qty };
  if (b.type === "craft" && Array.isArray(b.recipe) && b.recipe.every(isIngredient)) return { type: "craft", recipe: b.recipe };
  if (b.type === "equip" && (b.lure === null || (typeof b.lure === "string" && isLureKey(b.lure)))) return { type: "equip", lure: b.lure };
  if (b.type === "upgrade" && isUpgrade(b.kind)) return { type: "upgrade", kind: b.kind };
  if (b.type === "decor" && isDecor(b.item)) return { type: "decor", item: b.item };
  if (b.type === "diet" && typeof b.plantsOnly === "boolean") return { type: "diet", plantsOnly: b.plantsOnly };
  if (b.type === "sight" && isSpecies(b.species)) return { type: "sight", species: b.species };
  return null;
}

export function apply(p: Player, a: Action, now: number): Result {
  switch (a.type) {
    case "diet":
      return { ok: true, player: { ...p, plantsOnly: a.plantsOnly } };
    case "sight": {
      // A photo of an ancient visitor earns a research grant from the museum.
      const ancient = SPECIES[a.species].ancient;
      if (!ancient) return { ok: false, reason: "Only ancient creatures earn a research grant." };
      if (p.lastSightAt !== null && now - p.lastSightAt < SIGHT_GAP_MS) return { ok: false, reason: "The museum is still developing your last photo." };
      return { ok: true, grant: ancient.reward, player: {
        ...p, balance: p.balance + ancient.reward, earned: p.earned + ancient.reward, lastSightAt: now,
        sightings: { ...p.sightings, [a.species]: (p.sightings[a.species] ?? 0) + 1 },
      } };
    }
    case "catch": {
      if (SPECIES[a.species].ancient) return { ok: false, reason: "That one is protected. Photograph it instead." };
      if (SPECIES[a.species].predator) return { ok: false, reason: "An orca? Far too big to land." };
      if (p.lastCatchAt !== null && now - p.lastCatchAt < CATCH_GAP_MS) return { ok: false, reason: "Catches are coming in too fast." };
      const caught = { ...p.caught, [a.species]: (p.caught[a.species] ?? 0) + 1 };
      if (a.species === "diver") {
        // Sworn at, cuffed, and bailed out: bail is everything you have.
        const bail = Math.max(0, p.balance);
        return { ok: true, bail, player: { ...p, caught, balance: p.balance - bail, busts: p.busts + 1, lastCatchAt: now } };
      }
      if (p.plantsOnly && !isPlant(a.species) && a.species !== "jellyfish") return { ok: false, reason: "Plants only is on, so that one stays in the water." };
      if (a.species === "jellyfish") return { ok: true, player: { ...p, caught, balance: p.balance - 100, earned: p.earned - 100, lastCatchAt: now } };
      if (p.bucket.length >= capacity(p)) return { ok: false, reason: "The buckets are full. Ship them first." };
      return { ok: true, player: { ...p, caught, bucket: [...p.bucket, a.species], lastCatchAt: now } };
    }
    case "lose_lure": {
      // A special lure goes first; when its stack runs out the line falls back to plain jigs.
      const key = p.equipped;
      if (key && (p.tackle[key] ?? 0) > 0) {
        const tackle = { ...p.tackle, [key]: p.tackle[key] - 1 };
        if (tackle[key] <= 0) delete tackle[key];
        return { ok: true, player: { ...p, tackle, equipped: tackle[key] ? key : null } };
      }
      // Plain jigs come from the tackle box; when it's empty a new one costs $1, and if you can't pay the bait shop spots you one.
      if (p.lures > 0) return { ok: true, player: { ...p, lures: p.lures - 1 } };
      return { ok: true, player: p.balance >= LURE_PRICE ? { ...p, balance: p.balance - LURE_PRICE } : p };
    }
    case "ship": {
      if (!p.bucket.length) return { ok: false, reason: "The buckets are empty." };
      if (p.tripUntil !== null && now < p.tripUntil) return { ok: false, reason: "The snowmobile is still out." };
      const load = p.bucket.slice(0, TRAILER_CARRY[p.trailer] * BUCKET_SIZE);
      const counts = new Map<SpeciesId, number>();
      for (const s of load) counts.set(s, (counts.get(s) ?? 0) + 1);
      const lines = [...counts].map(([species, count]) => ({ species, count, price: priceAt(species, now) }));
      const gross = lines.reduce((sum, l) => sum + l.count * l.price, 0);
      // One can of fuel per trip; with none on hand it's bought at the dock out of the sale.
      const fuel = p.fuel > 0 ? 0 : fuelPrice(now);
      const total = gross - fuel;
      return {
        ok: true,
        sale: { total, gross, fuel, lines },
        player: {
          ...p, bucket: p.bucket.slice(load.length), fuel: Math.max(0, p.fuel - 1), balance: p.balance + total, earned: p.earned + gross,
          bestHaul: Math.max(p.bestHaul, gross), deliveries: p.deliveries + 1, tripUntil: now + TRIP_SECONDS[p.snowmobile - 1] * 1000,
        },
      };
    }
    case "buy": {
      const item = a.item;
      const cost = item === "lures" ? LURE_PACKS[a.qty]
        : item === "fuel" ? (FUEL_PACKS.includes(a.qty) ? a.qty * fuelPrice(now) : undefined)
        : isPreset(item) ? (a.qty === LURE_BATCH ? PRESET_LURES[item].price : undefined)
        : (a.qty === 1 || a.qty === 5 ? a.qty * INGREDIENTS[item].price : undefined);
      if (cost === undefined) return { ok: false, reason: "That pack isn't sold." };
      if (p.balance < cost) return { ok: false, reason: "Not enough BHN credit yet." };
      const balance = p.balance - cost;
      if (item === "lures" || item === "fuel") return { ok: true, player: { ...p, balance, [item]: p[item] + a.qty } };
      if (isPreset(item)) return { ok: true, player: { ...p, balance, tackle: { ...p.tackle, [item]: (p.tackle[item] ?? 0) + a.qty } } };
      return { ok: true, player: { ...p, balance, pantry: { ...p.pantry, [item]: (p.pantry[item] ?? 0) + a.qty } } };
    }
    case "craft": {
      const ids = [...new Set(a.recipe)];
      if (ids.length < 2 || ids.length > 3) return { ok: false, reason: "A recipe takes two or three different ingredients." };
      const missing = ids.find((id) => (p.pantry[id] ?? 0) < 1);
      if (missing) return { ok: false, reason: `You're out of ${INGREDIENTS[missing].name.toLowerCase()}.` };
      const pantry = { ...p.pantry };
      for (const id of ids) pantry[id] = (pantry[id] ?? 0) - 1;
      const key = recipeKey(ids);
      // A fresh batch goes straight on the line, so you can see how it does.
      return { ok: true, player: { ...p, pantry, tackle: { ...p.tackle, [key]: (p.tackle[key] ?? 0) + LURE_BATCH }, equipped: key } };
    }
    case "equip":
      if (a.lure !== null && (p.tackle[a.lure] ?? 0) < 1) return { ok: false, reason: "You don't have any of those lures." };
      return { ok: true, player: { ...p, equipped: a.lure } };
    case "upgrade": {
      const cost = upgradeCost(p, a.kind);
      if (cost === null) return { ok: false, reason: `${UPGRADES[a.kind].label} is already at the top level.` };
      if (p.balance < cost) return { ok: false, reason: "Not enough BHN credit yet." };
      return { ok: true, player: { ...p, balance: p.balance - cost, [a.kind]: p[a.kind] + 1 } };
    }
    case "decor": {
      const cost = decorCost(p, a.item);
      if (cost === null) return { ok: false, reason: `The ${DECOR[a.item].name.toLowerCase()} is already as grand as it gets.` };
      if (p.balance < cost) return { ok: false, reason: "Not enough BHN credit yet." };
      return { ok: true, player: { ...p, balance: p.balance - cost, decor: { ...p.decor, [a.item]: (p.decor[a.item] ?? 0) + 1 } } };
    }
  }
}

/** Rebuild a Player from stored columns, dropping anything malformed in the JSON fields. */
export function fromStored(row: {
  balanceCents: number; earnedCents: number; bestHaulCents: number; deliveries: number;
  caught: unknown; bucket: unknown; holes: number; snowmobile: number; shack: number;
  tripUntil: Date | null; lastCatchAt: Date | null; plantsOnly?: boolean;
  trailer?: number; buckets?: number; hooks?: number; lures?: number; fuel?: number; decor?: unknown; busts?: number;
  pantry?: unknown; tackle?: unknown; equipped?: string | null; sightings?: unknown; lastSightAt?: Date | null;
}): Player {
  const caught: Player["caught"] = {};
  if (row.caught && typeof row.caught === "object") {
    for (const [k, v] of Object.entries(row.caught as Record<string, unknown>)) if (isSpecies(k) && typeof v === "number" && v > 0) caught[k] = Math.floor(v);
  }
  const decor: Player["decor"] = {};
  if (row.decor && typeof row.decor === "object") {
    for (const [k, v] of Object.entries(row.decor as Record<string, unknown>)) if (isDecor(k) && typeof v === "number" && v > 0) decor[k] = Math.min(DECOR[k].levels.length, Math.floor(v));
  }
  const level = (n: number | undefined, kind: UpgradeKind) => Math.min(UPGRADES[kind].max, Math.max(UPGRADES[kind].min, Math.floor(n ?? UPGRADES[kind].min) || UPGRADES[kind].min));
  const buckets = level(row.buckets, "buckets");
  const bucket = Array.isArray(row.bucket)
    ? row.bucket.filter((s): s is SpeciesId => isSpecies(s) && s !== "jellyfish" && s !== "diver").slice(0, buckets * BUCKET_SIZE)
    : [];
  const count = (n: number | undefined, fallback: number) => Math.max(0, Math.floor(n ?? fallback) || 0);
  const pantry: Player["pantry"] = {}, tackle: Player["tackle"] = {}, sightings: Player["sightings"] = {};
  if (row.sightings && typeof row.sightings === "object") {
    for (const [k, v] of Object.entries(row.sightings as Record<string, unknown>)) if (isSpecies(k) && SPECIES[k].ancient && typeof v === "number" && v > 0) sightings[k] = Math.floor(v);
  }
  if (row.pantry && typeof row.pantry === "object") {
    for (const [k, v] of Object.entries(row.pantry as Record<string, unknown>)) if (isIngredient(k) && typeof v === "number" && v > 0) pantry[k] = Math.floor(v);
  }
  if (row.tackle && typeof row.tackle === "object") {
    for (const [k, v] of Object.entries(row.tackle as Record<string, unknown>)) if (isLureKey(k) && typeof v === "number" && v > 0) tackle[k] = Math.floor(v);
  }
  return {
    balance: row.balanceCents, earned: row.earnedCents, bestHaul: row.bestHaulCents, deliveries: row.deliveries, caught, bucket,
    holes: level(row.holes, "holes"), snowmobile: level(row.snowmobile, "snowmobile"), trailer: level(row.trailer ?? 0, "trailer"),
    buckets, shack: level(row.shack, "shack"), hooks: level(row.hooks, "hooks"),
    lures: count(row.lures, 5), fuel: count(row.fuel, 3), decor, busts: count(row.busts, 0),
    tripUntil: row.tripUntil ? row.tripUntil.getTime() : null, lastCatchAt: row.lastCatchAt ? row.lastCatchAt.getTime() : null,
    plantsOnly: row.plantsOnly === true,
    pantry, tackle, equipped: row.equipped && tackle[row.equipped] ? row.equipped : null,
    sightings, lastSightAt: row.lastSightAt ? row.lastSightAt.getTime() : null,
  };
}
export const toStored = (p: Player) => ({
  balanceCents: p.balance, earnedCents: p.earned, bestHaulCents: p.bestHaul, deliveries: p.deliveries,
  caught: p.caught, bucket: p.bucket, holes: p.holes, snowmobile: p.snowmobile, trailer: p.trailer, buckets: p.buckets,
  shack: p.shack, hooks: p.hooks, lures: p.lures, fuel: p.fuel, decor: p.decor, busts: p.busts,
  tripUntil: p.tripUntil === null ? null : new Date(p.tripUntil),
  lastCatchAt: p.lastCatchAt === null ? null : new Date(p.lastCatchAt),
  plantsOnly: p.plantsOnly, pantry: p.pantry, tackle: p.tackle, equipped: p.equipped,
  sightings: p.sightings, lastSightAt: p.lastSightAt === null ? null : new Date(p.lastSightAt),
});

export const money = (cents: number) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toFixed(2)}`;
