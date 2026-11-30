"use client";
/**
 * Shared state for the ice-fishing game. The header scene and the water band
 * are separate DOM branches, so they meet here: one small store read with
 * useSyncExternalStore, one serial queue of server actions, and an event bus
 * for the moments that cross between them (a jig, a fish leaving the water).
 */
import { useSyncExternalStore } from "react";
import { BUCKET_CAPACITY, type Action, type Player, type Sale, type SpeciesId, type UpgradeKind } from "@/lib/ice-fishing/game";

export interface BoardRow { name: string; earned: number; catches: number; you: boolean }
export interface GameState {
  status: "loading" | "ready" | "error";
  /** Plain-words reason shown in the header when something did not happen. */
  note: string | null;
  /** Server record with any catches still on their way to the server applied on top. */
  player: Player | null;
  board: BoardRow[];
  rank: number | null;
  /** Server clock minus this browser's clock, so countdowns and the market agree with the server. */
  offset: number;
  paused: boolean;
  /** Fish hooked but not yet in the bucket — they hold a bucket slot. */
  inFlight: number;
  sale: (Sale & { id: number }) | null;
  /** Last balance change, for the float beside the balance. */
  delta: { id: number; cents: number } | null;
}

const INITIAL: GameState = { status: "loading", note: null, player: null, board: [], rank: null, offset: 0, paused: false, inFlight: 0, sale: null, delta: null };
let state = INITIAL;
let server: Player | null = null;
let pending: SpeciesId[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function set(patch: Partial<GameState>) {
  state = { ...state, ...patch };
  emit();
}
/** Catches queued for the server are shown at once: into the bucket, or −$1 for a jellyfish. */
function withPending(p: Player | null): Player | null {
  if (!p) return p;
  let out = p;
  for (const s of pending) {
    if (s === "jellyfish") out = { ...out, balance: out.balance - 100 };
    else if (out.bucket.length < BUCKET_CAPACITY) out = { ...out, bucket: [...out.bucket, s] };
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
export function say(note: string) {
  set({ note });
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => set({ note: null }), 4000);
}

type Reply = { player?: Player; board?: BoardRow[]; rank?: number; sale?: Sale | null; now?: number; error?: string };
function absorb(r: Reply, sentAt: number) {
  if (r.now) set({ offset: Math.round(r.now - (sentAt + Date.now()) / 2) });
  if (r.player) server = r.player;
  set({ player: withPending(server), ...(r.board ? { board: r.board } : {}), ...(r.rank ? { rank: r.rank } : {}) });
}

let loading: Promise<void> | null = null;
export function ensureLoaded() {
  loading ??= (async () => {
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

const unqueue = (species: SpeciesId) => { const i = pending.indexOf(species); if (i >= 0) pending.splice(i, 1); };

// One request at a time, in order, so the server sees catches before the shipment that sells them.
let queue: Promise<unknown> = Promise.resolve();
function send(action: Action): Promise<Reply | null> {
  const run = queue.then(async () => {
    const sentAt = Date.now();
    try {
      const res = await fetch("/api/ice-fishing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(action) });
      const r = (await res.json()) as Reply;
      if (action.type === "catch") unqueue(action.species);
      absorb(r, sentAt);
      if (!res.ok) { say(r.error ?? "That didn't go through."); return null; }
      return r;
    } catch {
      if (action.type === "catch") unqueue(action.species);
      set({ player: withPending(server) });
      say("Lost the connection — that didn't save.");
      return null;
    }
  });
  queue = run;
  return run;
}

export const reserveSlot = () => set({ inFlight: state.inFlight + 1 });
export const releaseSlot = () => set({ inFlight: Math.max(0, state.inFlight - 1) });
export const bucketRoom = () => BUCKET_CAPACITY - (state.player?.bucket.length ?? 0) - state.inFlight;

let deltaId = 0;
/** A fish has landed in the bucket (or a jellyfish stung): show it now, save it in order. */
export function recordCatch(species: SpeciesId) {
  pending.push(species);
  set({
    player: withPending(server),
    inFlight: species === "jellyfish" ? state.inFlight : Math.max(0, state.inFlight - 1),
    ...(species === "jellyfish" ? { delta: { id: ++deltaId, cents: -100 } } : {}),
  });
  void send({ type: "catch", species });
}

let saleId = 0;
export async function ship() {
  const p = state.player;
  if (state.paused) return;
  if (!p?.bucket.length) { say("The bucket is empty — catch something first."); return; }
  if (p.tripUntil && gameNow() < p.tripUntil) { say(`The snowmobile is out — back in ${Math.ceil((p.tripUntil - gameNow()) / 1000)} s.`); return; }
  const r = await send({ type: "ship" });
  if (r?.sale) set({ sale: { ...r.sale, id: ++saleId }, delta: { id: ++deltaId, cents: r.sale.total } });
}

export async function buy(kind: UpgradeKind) {
  await send({ type: "upgrade", kind });
}

export const togglePause = () => set({ paused: !state.paused });

/** Vegetarian play: only sea vegetables come up. Saved to the player's own record; never shown to others. */
export async function setPlantsOnly(plantsOnly: boolean) {
  if (state.player?.plantsOnly === plantsOnly) return;
  await send({ type: "diet", plantsOnly });
}
