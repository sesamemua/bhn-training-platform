"use client";
/**
 * Shared state for the ice-fishing game. The header scene and the water band
 * are separate DOM branches, so they meet here: one small store read with
 * useSyncExternalStore, one serial queue of server actions, and an event bus
 * for the moments that cross between them (a jig, a catch leaving the water).
 */
import { useSyncExternalStore } from "react";
import {
  LURE_PRICE, capacity, type Action, type DecorId, type IngredientId, type Player, type PresetLure, type Sale, type SpeciesId, type Supply, type UpgradeKind,
} from "@/lib/ice-fishing/game";

export interface BoardRow { name: string; earned: number; catches: number; you: boolean }
export interface GameState {
  status: "loading" | "ready" | "error";
  /** Plain-words reason shown in the header when something did not happen. */
  note: string | null;
  /** Server record with any catches and lost lures still on their way to the server applied on top. */
  player: Player | null;
  board: BoardRow[];
  rank: number | null;
  /** Server clock minus this browser's clock, so countdowns and the market agree with the server. */
  offset: number;
  paused: boolean;
  /** The lake starts folded to a strip of shallows; opening it shows the depths. Remembered per browser. */
  lakeOpen: boolean;
  /** Shop, market and team card under the ice. Hidden until asked for; remembered per browser. */
  panelOpen: boolean;
  /** Catches hooked but not yet in a bucket — they hold a slot. */
  inFlight: number;
  /** Holes whose angler is at the police station, until this time (ms). */
  jailedUntil: number[];
  sale: (Sale & { id: number }) | null;
  /** Last balance change, for the float beside the balance. */
  delta: { id: number; cents: number } | null;
}

const INITIAL: GameState = {
  status: "loading", note: null, player: null, board: [], rank: null, offset: 0, paused: false,
  lakeOpen: false, panelOpen: false, inFlight: 0, jailedUntil: [0, 0, 0, 0], sale: null, delta: null,
};
let state = INITIAL;
let server: Player | null = null;
const pending: Action[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(patch: Partial<GameState>) {
  state = { ...state, ...patch };
  emit();
}
/** Catches and lost lures queued for the server are shown at once. */
function withPending(p: Player | null): Player | null {
  if (!p) return p;
  let out = p;
  for (const a of pending) {
    if (a.type === "lose_lure") out = out.lures > 0 ? { ...out, lures: out.lures - 1 } : out.balance >= LURE_PRICE ? { ...out, balance: out.balance - LURE_PRICE } : out;
    else if (a.type === "catch") {
      if (a.species === "jellyfish") out = { ...out, balance: out.balance - 100 };
      else if (a.species !== "diver" && out.bucket.length < capacity(out)) out = { ...out, bucket: [...out.bucket, a.species] };
    }
  }
  return out;
}

export function useGame(): GameState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => INITIAL);
}
export const readGame = () => state;
export const gameNow = () => Date.now() + state.offset;
/** Server-aligned clock that re-renders every `ms`; 0 during server render and hydration. */
export function useNow(ms = 1000) {
  const tick = useSyncExternalStore(
    (on) => { const t = setInterval(on, ms); return () => clearInterval(t); },
    () => Math.floor(gameNow() / ms),
    () => 0,
  );
  return tick * ms;
}
export const bus = new EventTarget();

let noteTimer: ReturnType<typeof setTimeout> | undefined;
export function say(note: string, ms = 4000) {
  set({ note });
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => set({ note: null }), ms);
}

// Per-browser view choices: lake open or folded, shop card shown or hidden.
const VIEW_KEY = "bhn-icefish-view";
function saveView() {
  try { localStorage.setItem(VIEW_KEY, JSON.stringify({ lake: state.lakeOpen, panel: state.panelOpen })); } catch { /* storage blocked: this visit only */ }
}
function loadView() {
  try {
    const v = JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as { lake?: boolean; panel?: boolean };
    set({ lakeOpen: v.lake === true, panelOpen: v.lake === true && v.panel === true });
  } catch { /* first visit or storage blocked: folded */ }
}
export function openLake() { set({ lakeOpen: true }); saveView(); }
export function closeLake() { set({ lakeOpen: false, panelOpen: false }); saveView(); }
/** The shop card lives in the open lake, so asking for it opens the lake too. */
export function togglePanel() { set(state.panelOpen ? { panelOpen: false } : { panelOpen: true, lakeOpen: true }); saveView(); }

type Reply = { player?: Player; board?: BoardRow[]; rank?: number; sale?: Sale | null; bail?: number | null; grant?: number | null; now?: number; error?: string };
function absorb(r: Reply, sentAt: number) {
  if (r.now) set({ offset: Math.round(r.now - (sentAt + Date.now()) / 2) });
  if (r.player) server = r.player;
  set({ player: withPending(server), ...(r.board ? { board: r.board } : {}), ...(r.rank ? { rank: r.rank } : {}) });
}

let loading: Promise<void> | null = null;
export function ensureLoaded() {
  loading ??= (async () => {
    loadView();
    const sentAt = Date.now();
    try {
      const res = await fetch("/api/ice-fishing", { cache: "no-store" });
      const r = (await res.json()) as Reply;
      if (!res.ok) throw new Error(r.error ?? "Could not load your record.");
      absorb(r, sentAt);
      set({ status: "ready" });
    } catch (e) {
      loading = null;
      set({ status: "error", note: e instanceof Error ? e.message : "Could not load your record." });
    }
  })();
  return loading;
}

const unqueue = (a: Action) => { const i = pending.indexOf(a); if (i >= 0) pending.splice(i, 1); };
// One request at a time, in order, so the server sees catches before the shipment that sells them.
let queue: Promise<unknown> = Promise.resolve();
let lastCatchSent = 0;
function send(action: Action): Promise<Reply | null> {
  const run = queue.then(async () => {
    // Two catches landing together (a double catch) are spaced so the server's rate check accepts both.
    if (action.type === "catch") {
      const wait = lastCatchSent + 320 - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      lastCatchSent = Date.now();
    }
    const sentAt = Date.now();
    try {
      const res = await fetch("/api/ice-fishing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
      const r = (await res.json()) as Reply;
      unqueue(action);
      absorb(r, sentAt);
      if (!res.ok) { say(r.error ?? "That didn't go through."); return null; }
      return r;
    } catch {
      unqueue(action);
      set({ player: withPending(server) });
      say("Lost the connection — that didn't save.");
      return null;
    }
  });
  queue = run;
  return run;
}
/** Show it at once, then save it in order. */
function sendNow(action: Action) {
  pending.push(action);
  set({ player: withPending(server) });
  return send(action);
}

export const reserveSlot = () => set({ inFlight: state.inFlight + 1 });
export const releaseSlot = () => set({ inFlight: Math.max(0, state.inFlight - 1) });
export const bucketRoom = () => (state.player ? capacity(state.player) - state.player.bucket.length : 0) - state.inFlight;

let deltaId = 0;
/** A catch has landed in a bucket (or a jellyfish stung, or a diver was hooked). */
export async function recordCatch(species: SpeciesId) {
  const kept = species !== "jellyfish" && species !== "diver";
  set({ inFlight: kept ? Math.max(0, state.inFlight - 1) : state.inFlight, ...(species === "jellyfish" ? { delta: { id: ++deltaId, cents: -100 } } : {}) });
  const r = await sendNow({ type: "catch", species });
  if (species === "diver" && r && r.bail != null) {
    set({ delta: { id: ++deltaId, cents: -r.bail } });
    say(r.bail > 0 ? `Busted! Bail took your entire fortune: ${(r.bail / 100).toFixed(2)} BHN credit.` : "Busted! Lucky for you, there was nothing to take.", 9000);
  }
}
/** A fish stole a lure. */
export function loseLure() {
  const p = state.player;
  if (p && p.lures === 0 && p.balance >= LURE_PRICE) set({ delta: { id: ++deltaId, cents: -LURE_PRICE } });
  void sendNow({ type: "lose_lure" });
}

let saleId = 0;
export async function ship() {
  const p = state.player;
  if (state.paused) return;
  if (!p?.bucket.length) { say("The buckets are empty — catch something first."); return; }
  if (p.tripUntil && gameNow() < p.tripUntil) { say(`The snowmobile is out — back in ${Math.ceil((p.tripUntil - gameNow()) / 1000)} s.`); return; }
  const r = await send({ type: "ship" });
  if (r?.sale) {
    set({ sale: { ...r.sale, id: ++saleId }, delta: { id: ++deltaId, cents: r.sale.total } });
    if (r.sale.fuel) say(`No fuel on hand, so a can was bought at the dock for ${(r.sale.fuel / 100).toFixed(2)} BHN credit.`);
  }
}

export async function buy(kind: UpgradeKind) { await send({ type: "upgrade", kind }); }
export async function buySupply(item: Supply | IngredientId | PresetLure, qty: number) { await send({ type: "buy", item, qty }); }
export async function build(item: DecorId) { await send({ type: "decor", item }); }
/** Lure lab: mix two or three ingredients into five lures (they go straight on the line). */
export async function craft(recipe: IngredientId[]) { await send({ type: "craft", recipe }); }
export async function equip(lure: string | null) { await send({ type: "equip", lure }); }
/** A photo of an ancient visitor: the museum pays a research grant. */
export async function sight(species: SpeciesId) {
  const r = await send({ type: "sight", species });
  if (r?.grant) { set({ delta: { id: ++deltaId, cents: r.grant } }); say(`Photo logged with the museum: +${(r.grant / 100).toFixed(2)} BHN credit research grant.`); }
}

export const togglePause = () => set({ paused: !state.paused });
/** The angler at this hole is at the police station for a while. */
export function jail(hole: number, ms: number) { set({ jailedUntil: state.jailedUntil.map((t, i) => (i === hole ? Date.now() + ms : t)) }); }

/** Vegetarian play: only sea vegetables come up. Saved to the player's own record; never shown to others. */
export async function setPlantsOnly(plantsOnly: boolean) {
  if (state.player?.plantsOnly === plantsOnly) return;
  await send({ type: "diet", plantsOnly });
}
