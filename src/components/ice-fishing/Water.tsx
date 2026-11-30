"use client";

import { useEffect, useRef, useState } from "react";
import { ANCIENT_CHANCE, SPECIES, hookChance, inShallows, isPlant, money, pickAncient, pickSpecies, priceAt, type Kind, type SpeciesId } from "@/lib/ice-fishing/game";
import { ART_SIZE, CreatureArt, LENGTH, artFor, type Art } from "./art";
import { FACTS } from "./facts";
import { HOLES, RIG, zoneX } from "./layout";
import { Panels } from "./Panels";
import { say as announce, bucketRoom, bus, ensureLoaded, gameNow, loseLure, openLake, readGame, recordCatch, releaseSlot, reserveSlot, sight, useGame } from "./store";
import styles from "./ice-fishing.module.css";

/**
 * The water under the ice. Folded, it is a strip of shallows with fish going
 * by; opened, it shows the depths: schools near the top, squid and tuna in the
 * middle, crabs, lobsters, octopus, flounder, shrimp and urchins on the bed,
 * sea vegetables drifting in slowly from the side, now and then a diver, and
 * about one lake in five an ancient creature to photograph (never to hook).
 * Clicking a line jigs its lure; the nearest creature in reach decides on the
 * spot — hooked, steals the lure, or isn't fooled — and shows it when it gets
 * there. A double-hook rig can bring up two at once.
 */
type Mode = "wander" | "approach" | "sniff" | "bite" | "flee" | "reel" | "leave" | "hunt";
type Outcome = "hook" | "nibble" | "ignore";
interface Creature {
  id: number; sp: SpeciesId; kind: Kind; art: Art; len: number; scale: number;
  x: number; y: number; vx: number; vy: number; face: number; faceS: number; phase: number;
  mode: Mode; t: number; tx: number; ty: number; cruise: number; retarget: number; life: number;
  hole: number; side: number; slot: number; outcome: Outcome | null; fast: boolean; lit: number;
  /** School followers keep station on a leader. */
  leader: Creature | null; offX: number; offY: number;
  anchored: boolean; grow: number; burst: number; ancient: boolean; photographed: boolean;
  /** Orcas: the fish being chased. */
  prey: Creature | null;
  el: HTMLDivElement | null; part: Record<string, Element | null>; sway: { el: Element; px: number; py: number }[];
}
interface Lure { x: number; base: number; y: number; target: number | null; jig: number; tug: number; reeling: boolean; lowering: boolean; line: HTMLSpanElement | null; takers: Creature[] }
interface Label { text: string; tone: "good" | "bad" | "warn" | "muted"; key: number }

/** How close (px) a creature must be to notice a jig. */
const REACH = 110;
const BED = 12;
const SNIFF: Partial<Record<SpeciesId, string>> = {
  trout: "The trout isn't fooled", pike: "The pike just stares", walleye: "The walleye swims on", tuna: "Too smart, that tuna",
  sturgeon: "The sturgeon has seen it all", crab: "The crab walks off", lobster: "The lobster isn't hungry", octopus: "The octopus pokes it and leaves",
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const ease = (k: number) => k * k * (3 - 2 * k);
const PARTS = ["rear", "tail", "mantle", "arms", "legs-a", "legs-b", "claws", "fringe", "spines", "bell", "tentacles", "fins", "sheet"];
let labelKey = 0;

export function IceFishingWater() {
  const g = useGame();
  const open = g.lakeOpen;
  const holesOpen = g.player?.holes ?? 1;
  const zone = useRef<HTMLDivElement>(null);
  const school = useRef(new Map<number, Creature>());
  const lures = useRef<Lure[]>(HOLES.map((h) => ({ x: zoneX(h.x), base: 40, y: 40, target: null, jig: 0, tug: 0, reeling: false, lowering: false, line: null, takers: [] })));
  const jig = useRef<((hole: number) => void) | null>(null);
  const [ids, setIds] = useState<number[]>([]);
  const [labels, setLabels] = useState<Record<number, Label>>({});
  const [snap, setSnap] = useState<{ x: number; y: number; text: string; key: number } | null>(null);
  const [hover, setHover] = useState<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    void ensureLoaded();
    let raf = 0, last = performance.now(), time = 0, nextId = 0, spawnIn = 0, plantIn = 0, ancientIn = 45, orcaIn = 30, wasOpen: boolean | null = null;
    const cs = school.current, ls = lures.current;
    const say = (hole: number, text: string, tone: Label["tone"]) => setLabels((l) => ({ ...l, [hole]: { text, tone, key: ++labelKey } }));
    const size = () => ({ W: zone.current?.clientWidth ?? 540, H: zone.current?.clientHeight ?? 86 });
    const tall = (c: Creature) => ART_SIZE[c.art].h * c.scale * (c.anchored ? c.grow : 1);
    const onBed = (c: Creature, H: number) => H - BED - (ART_SIZE[c.art].h * c.scale) / 2 + 2;
    const hugsBed = (c: Creature) => c.kind === "bottom" || (c.kind === "plant" && !SPECIES[c.sp].depth);
    const swimY = (sp: SpeciesId, H: number, deep: boolean) => {
      const d = SPECIES[sp].depth ?? [0.2, 0.8];
      return deep ? 16 + rand(d[0], d[1]) * (H - BED - 34) : rand(14, H - 14);
    };
    const sync = () => setIds([...cs.keys()]);

    const make = (sp: SpeciesId, W: number, H: number, deep: boolean, x?: number): Creature => {
      const kind = SPECIES[sp].kind, art = artFor(sp), len = rand(...LENGTH[sp]);
      const c: Creature = {
        id: ++nextId, sp, kind, art, len, scale: len / ART_SIZE[art].w, x: x ?? W + len, y: 0, vx: -10, vy: 0, face: 1, faceS: 1,
        phase: rand(0, 6), mode: "wander", t: 0, tx: rand(W * 0.25, W - 30), ty: 0, cruise: 12, retarget: rand(3, 6), life: rand(50, 120),
        hole: -1, side: 1, slot: 0, outcome: null, fast: false, lit: -1, leader: null, offX: 0, offY: 0,
        anchored: !!SPECIES[sp].anchored, grow: 1, burst: rand(0.4, 1.4), ancient: !!SPECIES[sp].ancient, photographed: false, prey: null, el: null, part: {}, sway: [],
      };
      if (c.ancient) { c.life = rand(40, 60); c.cruise = len > 90 ? rand(7, 11) : rand(8, 13); }
      if (hugsBed(c)) c.y = onBed(c, H); else c.y = swimY(sp, H, deep);
      if (kind === "plant") { c.vx = -rand(2, 4); c.life = 9999; }            // drifts in slower than a crab walks
      if (kind === "diver") { c.cruise = rand(10, 14); c.life = rand(30, 50); }
      if (c.anchored) { c.x = rand(30, W - 30); c.vx = 0; c.grow = 0; }      // urchins settle on the bed
      if (kind === "jelly") { c.x = rand(W * 0.3, W - 30); c.y = -30; c.vx = 0; c.vy = 7; }
      c.ty = c.y;
      return c;
    };
    const add = (c: Creature) => cs.set(c.id, c);
    const remove = (c: Creature) => {
      cs.delete(c.id);
      for (const o of cs.values()) if (o.leader === c) o.leader = null;
    };
    /** A school arrives together; anything else alone. `scatter` places it already inside the lake. */
    const spawnAnimal = (W: number, H: number, scatter: boolean) => {
      const game = readGame(), deep = game.lakeOpen;
      const sp = pickSpecies(game.player?.shack ?? 1, Math.random(), game.player?.plantsOnly ?? false, (s) => !isPlant(s) && (deep || inShallows(s)));
      const lead = make(sp, W, H, deep, scatter ? rand(40, W - 30) : undefined);
      add(lead);
      const sch = SPECIES[sp].school;
      if (sch) {
        const n = Math.round(rand(sch[0], sch[1])) - 1;
        for (let i = 0; i < n; i++) {
          const f = make(sp, W, H, deep, lead.x + rand(8, 30));
          Object.assign(f, { leader: lead, offX: rand(10, 30) * (i % 2 ? -0.6 : 1), offY: rand(-12, 12), y: lead.y });
          add(f);
        }
      }
    };
    /** About one check in five, something prehistoric swims through. */
    const maybeAncient = (W: number, H: number) => {
      if ([...cs.values()].some((c) => c.ancient) || Math.random() >= ANCIENT_CHANCE) return;
      add(make(pickAncient(), W, H, true));
      announce("Something ancient is swimming by — click it to take a photo.", 8000);
      sync();
    };
    /** Now and then an orca comes in to hunt: it takes one fish and leaves. */
    const maybeOrca = (W: number, H: number) => {
      if ([...cs.values()].some((c) => c.sp === "orca") || Math.random() >= 0.35) return;
      const o = make("orca", W, H, true);
      o.mode = "hunt";
      add(o);
      announce("An orca swims in, hunting.", 6000);
      sync();
    };
    const pickPrey = (o: Creature) => [...cs.values()]
      .filter((c) => c.mode === "wander" && c.kind === "fish" && !c.ancient && c.sp !== "orca" && c.len < 70)
      .sort((a, b) => Math.hypot(a.x - o.x, a.y - o.y) - Math.hypot(b.x - o.x, b.y - o.y))[0] ?? null;
    const spawnPlant = (W: number, H: number, scatter: boolean) => {
      const game = readGame();
      add(make(pickSpecies(game.player?.shack ?? 1, Math.random(), game.player?.plantsOnly ?? false, isPlant), W, H, true, scatter ? rand(40, W - 20) : undefined));
    };

    /** Swim towards a point: mostly level, slowing on arrival, turning gradually. */
    const steer = (c: Creature, tx: number, ty: number, speed: number, dt: number, agility = 1.1, vertical = 0.55) => {
      const dx = tx - c.x, dy = ty - c.y, d = Math.hypot(dx, dy) || 1;
      const s = speed * Math.min(1, Math.max(0.12, d / 40)), k = Math.min(1, agility * dt);
      c.vx += ((dx / d) * s - c.vx) * k;
      c.vy += ((dy / d) * s * vertical - c.vy) * k;
    };
    const walk = (c: Creature, tx: number, speed: number, dt: number) => {
      const dx = tx - c.x;
      c.vx += (Math.sign(dx) * Math.min(speed, Math.abs(dx) * 2) - c.vx) * Math.min(1, 3 * dt);
      c.vy = 0;
    };
    const wanderTo = (c: Creature, W: number, H: number) => {
      c.retarget = rand(4, 10);
      const deep = readGame().lakeOpen;
      if (c.kind === "bottom") {
        c.tx = rand(30, W - 20);
        c.cruise = c.anchored ? 0 : Math.random() < 0.35 ? 0 : c.sp === "octopus" ? rand(4, 9) : c.sp === "flounder" ? rand(3, 7) : c.sp === "shrimp" ? rand(3, 6) : rand(6, 12);
      } else if (c.kind === "jelly") { c.tx = rand(20, W - 20); c.ty = swimY(c.sp, H, deep); c.cruise = rand(4, 7); }
      else { c.tx = rand(30, W - 25); c.ty = swimY(c.sp, H, deep); c.cruise = c.kind === "diver" ? rand(10, 14) : c.ancient ? (c.len > 90 ? rand(7, 11) : rand(8, 13)) : Math.random() < 0.25 ? 4 : rand(12, 24); }
      // Curious about the lures: half the time the next stop is near an open line.
      if (c.kind !== "jelly" && c.kind !== "diver" && !c.anchored && !c.ancient && Math.random() < 0.5) {
        const l = ls[Math.floor(Math.random() * (readGame().player?.holes ?? 1))];
        c.tx = Math.min(W - 25, Math.max(30, l.x + rand(-60, 60)));
      }
    };
    const release = (c: Creature) => {
      const l = ls[c.hole];
      if (l) { l.takers = l.takers.filter((t) => t !== c); if (!l.takers.length && !l.reeling) l.target = null; }
      c.hole = -1;
    };
    /** Leave the lure and swim off before wandering again. */
    const flee = (c: Creature, W: number, H: number) => {
      const l = ls[c.hole];
      c.mode = "flee"; c.t = 0;
      c.tx = Math.min(W - 20, Math.max(30, (l?.x ?? c.x) + c.side * rand(110, 190)));
      c.ty = hugsBed(c) ? c.y : swimY(c.sp, H, readGame().lakeOpen);
      release(c);
    };
    const kept = (c: Creature) => c.kind !== "jelly" && c.kind !== "diver";

    jig.current = (hole) => {
      const game = readGame(), l = ls[hole], p = game.player;
      if (game.status !== "ready") return say(hole, game.status === "error" ? "Can't reach your record" : "Loading your record…", "muted");
      if (game.paused) return say(hole, "Paused — press Resume", "muted");
      if (game.jailedUntil[hole] > Date.now()) return say(hole, "This angler is at the police station", "warn");
      if (l.takers.length || l.reeling || l.lowering) return say(hole, "This line is busy", "muted");
      l.jig = 0.7;
      bus.dispatchEvent(new CustomEvent("jig", { detail: hole }));
      const H = size().H, plantsOnly = p?.plantsOnly ?? false;
      const reach = (c: Creature) => {
        const dx = Math.abs(c.x - l.x);
        if (c.kind === "bottom" && !c.anchored) return dx;
        if (c.anchored || hugsBed(c)) return dx < 45 ? dx : Infinity;   // the lure drops straight down to it
        return Math.hypot(c.x - l.x, c.y - l.base);
      };
      const near = [...cs.values()]
        .filter((c) => c.mode === "wander" && !c.ancient && !SPECIES[c.sp].predator && c.grow >= 0.6 && (!plantsOnly || c.kind === "plant" || c.kind === "jelly" || c.kind === "diver"))
        .map((c) => ({ c, d: reach(c) })).filter((o) => o.d < REACH).sort((a, b) => a.d - b.d);
      if (!near.length) return say(hole, plantsOnly ? "No sea vegetables near this lure" : "Nothing near this lure", "muted");
      const swims = (c: Creature) => c.kind === "fish" || c.kind === "squid";
      const picks = [near[0].c];
      if ((p?.hooks ?? 1) >= 2 && swims(picks[0])) { const second = near.slice(1).find((o) => swims(o.c)); if (second) picks.push(second.c); }
      let room = bucketRoom();
      for (const [i, c] of picks.entries()) {
        const roll = Math.random(), pc = hookChance(c.sp, p?.shack ?? 1, p?.equipped ?? null);
        c.outcome = c.kind === "jelly" ? (roll < 0.6 ? "hook" : "ignore")
          : c.kind === "diver" ? (roll < 0.7 ? "hook" : "ignore")
          : c.kind === "plant" ? (roll < pc ? "hook" : "ignore")
          : roll < pc ? "hook" : roll < pc + (1 - pc) / 2 ? "nibble" : "ignore";
        if (c.outcome === "hook" && kept(c)) {
          if (room <= 0) { if (i === 0) return say(hole, "Buckets full — click them to ship", "warn"); c.outcome = "ignore"; }
          else { room--; reserveSlot(); }
        }
        Object.assign(c, { mode: "approach", t: 0, hole, slot: i, side: c.x >= l.x ? 1 : -1 });
      }
      l.takers = picks;
      const first = picks[0];
      if (first.kind === "bottom") l.target = H - BED - 4 - (first.anchored ? tall(first) * 0.4 : 0);
      else if (first.kind === "plant") l.target = hugsBed(first) ? H - BED - tall(first) * 0.6 : first.y;
    };

    const draw = (c: Creature, dt: number, pitch: number, H: number) => {
      const art = ART_SIZE[c.art], speed = Math.hypot(c.vx, c.vy), struggling = c.mode === "bite" || c.mode === "reel";
      const set = (name: string, transform: string) => c.part[name]?.setAttribute("transform", transform);
      let yaw = 0;
      switch (c.art) {
        case "fish": {
          // The swim: tail beat quickens with speed and the body bends in a wave from head to tail.
          const beat = struggling ? 7 : 1.1 + speed * 0.09, amp = struggling ? 30 : 7 + Math.min(16, speed * 0.6);
          c.phase += dt * beat * Math.PI * 2;
          yaw = Math.sin(c.phase - 2.2) * amp * (struggling ? 0.4 : 0.12);
          set("rear", `rotate(${(Math.sin(c.phase - 1.1) * amp * 0.38).toFixed(2)} 23 10)`);
          set("tail", `rotate(${(Math.sin(c.phase) * amp).toFixed(2)} 35.5 10)`);
          break;
        }
        case "squid": {
          c.phase += dt * (struggling ? 4 : 1.6) * Math.PI * 2;
          const pulse = Math.sin(c.phase);
          set("mantle", `translate(13 9) scale(${(1 + pulse * 0.06).toFixed(3)} ${(1 - pulse * 0.12).toFixed(3)}) translate(-13 -9)`);
          set("arms", `rotate(${(Math.sin(c.phase - 1) * (struggling ? 14 : 6)).toFixed(2)} 28 9)`);
          break;
        }
        case "jelly": {
          c.phase += dt * 0.9 * Math.PI * 2;
          const pulse = Math.sin(c.phase);
          set("bell", `translate(13 8) scale(${(1 + pulse * 0.08).toFixed(3)} ${(1 - pulse * 0.1).toFixed(3)}) translate(-13 -8)`);
          set("tentacles", `rotate(${(Math.sin(c.phase - 1) * 6).toFixed(2)} 13 13)`);
          if (c.mode === "wander" || c.mode === "flee") c.vy -= Math.max(0, Math.cos(c.phase)) * 10 * dt;
          break;
        }
        case "diver":
          c.phase += dt * 2.2 * Math.PI * 2;
          set("fins", `rotate(${(Math.sin(c.phase) * (struggling ? 22 : 12)).toFixed(2)} 44 11)`);
          if (struggling) yaw = Math.sin(c.phase * 0.7) * 10;
          break;
        case "flounder":
          c.phase += dt * (speed > 1 || struggling ? 3 : 0.6) * Math.PI * 2;
          set("fringe", `translate(20 7) skewX(${(Math.sin(c.phase) * 14).toFixed(2)}) translate(-20 -7)`);
          if (struggling) yaw = Math.sin(c.phase) * 10;
          break;
        case "urchin":
          c.phase += dt * 0.4 * Math.PI * 2;
          set("spines", `rotate(${(Math.sin(c.phase) * (struggling ? 8 : 2)).toFixed(2)} 11 11)`);
          if (c.mode === "leave") c.grow = Math.max(0, c.grow - dt / 2); else if (c.grow < 1) c.grow = Math.min(1, c.grow + dt / 2);
          break;
        case "octopus": {
          const moving = speed > 1 || struggling;
          c.phase += dt * (struggling ? 3 : moving ? 1.4 : 0.5) * Math.PI * 2;
          c.sway.forEach((s, i) => s.el.setAttribute("transform", `rotate(${(Math.sin(c.phase + i * 0.8) * (struggling ? 22 : moving ? 12 : 6)).toFixed(2)} ${s.px} ${s.py})`));
          break;
        }
        case "trilobite": case "horseshoe": {
          c.phase += dt * (speed > 1 ? 2 : 0.4) * Math.PI * 2;
          set("legs-a", `rotate(${(Math.sin(c.phase) * 10).toFixed(2)} 13 10)`);
          set("tail", `rotate(${(Math.sin(c.phase * 0.5) * 6).toFixed(2)} 24 9)`);
          break;
        }
        case "ammonite":
          c.phase += dt * 1.2 * Math.PI * 2;
          set("arms", `rotate(${(Math.sin(c.phase) * 10).toFixed(2)} 6 16)`);
          break;
        case "anomalocaris": case "plesiosaur": {
          // Flaps ripple front to back (Anomalocaris); flippers paddle in pairs (plesiosaur).
          c.phase += dt * (c.art === "plesiosaur" ? 0.7 : 1.8) * Math.PI * 2;
          c.sway.forEach((s, i) => s.el.setAttribute("transform", `rotate(${(Math.sin(c.phase - (c.art === "plesiosaur" ? (i % 2) * 1.6 : Math.floor(i / 2) * 0.7)) * (c.art === "plesiosaur" ? 18 : 22)).toFixed(2)} ${s.px} ${s.py})`));
          set("claws", `rotate(${(Math.sin(c.phase * 0.5) * 12).toFixed(2)} 5 11)`);
          break;
        }
        case "crab": case "lobster": case "shrimp": {
          const moving = speed > 1 || struggling;
          c.phase += dt * (struggling ? 5 : moving ? 1.5 + speed * 0.25 : 0.25) * Math.PI * 2;
          const leg = Math.sin(c.phase) * (moving ? 14 : 3);
          const [ax, ay, bx, by, kx, ky] = c.art === "crab" ? [12, 14, 24, 14, 18, 10] : c.art === "lobster" ? [20, 15, 24, 15, 14, 12] : [11, 10, 11, 10, 11, 7];
          set("legs-a", `rotate(${leg.toFixed(2)} ${ax} ${ay})`);
          set("legs-b", `rotate(${(-leg).toFixed(2)} ${bx} ${by})`);
          set("claws", `rotate(${(Math.sin(c.phase * 0.5) * (struggling ? 14 : 5)).toFixed(2)} ${kx} ${ky})`);
          if (c.art === "shrimp") set("tail", `rotate(${(Math.max(0, Math.sin(c.phase * 0.7)) * (struggling ? 30 : 10)).toFixed(2)} 11 7)`);
          if (struggling) yaw = Math.sin(c.phase) * 8;
          break;
        }
        default: {
          // Plants: fronds sway, sheets ripple; mid-water sheets also turn slowly as they drift.
          c.phase += dt * 0.55 * Math.PI * 2;
          const lean = (c.mode === "approach" || c.mode === "bite") && c.hole >= 0 ? Math.sign(ls[c.hole].x - c.x) * 9 : 0;
          c.sway.forEach((s, i) => s.el.setAttribute("transform", `rotate(${(Math.sin(c.phase + i * 0.9) * (c.art === "grapes" ? 3 : 6) + lean).toFixed(2)} ${s.px} ${s.py})`));
          if (c.part.sheet) {
            set("sheet", `translate(16 9) skewX(${(Math.sin(c.phase) * 10).toFixed(2)}) scale(1 ${(1 + Math.sin(c.phase * 1.3) * 0.12).toFixed(3)}) translate(-16 -9)`);
            yaw = Math.sin(c.phase * 0.5) * 12;
          }
        }
      }
      if (c.kind !== "jelly" && c.kind !== "plant" && c.art !== "urchin" && c.art !== "ammonite") c.faceS += (c.face - c.faceS) * Math.min(1, 5 * dt);
      if (!c.el) return;
      const drawn = c.scale * (c.anchored ? Math.max(0.01, c.grow) : 1);
      const y = c.anchored && c.mode !== "reel" ? H - BED + 3 - (art.h * drawn) / 2 : c.y;
      c.el.style.transform = `translate(${(c.x - art.w / 2).toFixed(1)}px, ${(y - art.h / 2).toFixed(1)}px) rotate(${(pitch + yaw).toFixed(2)}deg) scale(${(c.faceS * drawn).toFixed(3)}, ${drawn.toFixed(3)})`;
      const lit = Math.max(0.62, Math.round((1.05 - (Math.max(0, y) / H) * 0.55) * 50) / 50);
      if (lit !== c.lit) { c.lit = lit; c.el.style.filter = `brightness(${lit})`; }
    };

    const step = (dt: number) => {
      const game = readGame(), deep = game.lakeOpen;
      time += dt;
      const { W, H } = size(), bed = H - BED;

      // Folding the lake sends everything below the shallows out of view; opening it fills the depths at once.
      if (wasOpen !== deep) {
        if (!deep) for (const c of [...cs.values()]) if (c.hole < 0 && (isPlant(c.sp) || !inShallows(c.sp))) remove(c);
        if (deep && wasOpen === false) { for (let i = 0; i < 6; i++) spawnAnimal(W, H, true); for (let i = 0; i < 5; i++) spawnPlant(W, H, true); maybeAncient(W, H); }
        if (wasOpen === null) { for (let i = 0; i < (deep ? 8 : 4); i++) spawnAnimal(W, H, true); if (deep) { for (let i = 0; i < 5; i++) spawnPlant(W, H, true); maybeAncient(W, H); } }
        wasOpen = deep;
        sync();
      }
      const animals = [...cs.values()].filter((c) => c.kind !== "plant" && !c.ancient && !SPECIES[c.sp].predator).length;
      const plants = [...cs.values()].filter((c) => c.kind === "plant").length;
      spawnIn -= dt; plantIn -= dt; ancientIn -= dt;
      if (ancientIn <= 0) { ancientIn = 45; if (deep) maybeAncient(W, H); }
      orcaIn -= dt;
      if (orcaIn <= 0) { orcaIn = 50; if (deep) maybeOrca(W, H); }
      if (spawnIn <= 0 && animals < (deep ? 9 + (game.player?.holes ?? 1) : 7)) { spawnAnimal(W, H, false); spawnIn = rand(1, 3); sync(); }
      if (plantIn <= 0 && deep && plants < (game.player?.plantsOnly ? 11 : 7)) { spawnPlant(W, H, false); plantIn = rand(2, 5); sync(); }

      ls.forEach((l, i) => {
        l.base = deep ? Math.round(16 + HOLES[i].depth * (H - BED - 34)) : Math.round(H * 0.45);
        if (!l.reeling) {
          const goal = l.target ?? l.base, dy = goal - l.y;
          if (Math.abs(dy) > 0.6) l.y += Math.sign(dy) * Math.min(Math.abs(dy), 55 * dt);
          else if (l.lowering) l.lowering = false;
        }
        // Reel in once everything on the hook has hold of it; a straggler still on its way loses interest.
        if (!l.reeling && l.takers.length) {
          const hooked = l.takers.filter((c) => c.mode === "bite" && c.outcome === "hook");
          const coming = l.takers.filter((c) => c.mode === "approach");
          if (hooked.length && hooked.every((c) => c.t >= (c.kind === "plant" ? 0.5 : 0.9)) && (!coming.length || hooked[0].t > 2.5)) {
            coming.forEach((c) => { if (c.outcome === "hook" && kept(c)) releaseSlot(); flee(c, W, H); });
            l.reeling = true; l.tug = 0;
            hooked.forEach((c, k) => { c.mode = "reel"; c.t = 0; c.slot = k; });
            const names = hooked.map((c) => SPECIES[c.sp].name);
            if (hooked[0].kind === "diver") say(i, "Uh-oh. You hooked a diver!", "bad");
            else say(i, hooked.length > 1 ? `Double catch! ${names.join(" + ")}` : `${hooked[0].kind === "plant" ? "Snagged" : "Hooked"}! ${names[0]}`, "good");
          }
        }
        l.jig = Math.max(0, l.jig - dt);
        const shake = l.jig > 0 ? Math.sin(l.jig * 40) * 5 : !l.takers.length && !l.reeling ? Math.sin(time * 2.2 + i * 1.7) * 3 : 0;
        if (l.line) l.line.style.height = `${Math.max(0, l.y + shake + l.tug)}px`;
      });

      for (const c of [...cs.values()]) {
        c.t += dt;
        const l = c.hole >= 0 ? ls[c.hole] : null;
        let pitch = 0;
        if (!deep) c.y = Math.min(H - 14, Math.max(14, c.y));
        if (c.mode === "wander") {
          c.life -= dt; c.retarget -= dt;
          if (c.life <= 0) { c.mode = "leave"; c.cruise = Math.max(c.cruise, 10); }
          else if (c.kind === "plant") {
            // Drifting with the current; a mid-water sheet bobs a little.
            if (!hugsBed(c)) c.vy = Math.sin(time * 0.7 + c.id) * 2;
            if (c.x < 6) { remove(c); sync(); continue; }
          } else if (c.leader && c.leader.mode !== "reel" && cs.has(c.leader.id)) {
            // A school keeps formation around its leader.
            steer(c, c.leader.x + c.offX, c.leader.y + c.offY, Math.max(14, Math.hypot(c.leader.vx, c.leader.vy) + 8), dt, 2.4, 0.9);
          } else {
            const arrived = hugsBed(c) ? Math.abs(c.tx - c.x) < 4 && c.retarget < 3 : Math.hypot(c.tx - c.x, c.ty - c.y) < 10;
            if (c.retarget <= 0 || arrived) wanderTo(c, W, H);
            if (c.kind === "squid") {
              // Jet in bursts, mantle first, then glide.
              c.burst -= dt;
              if (c.burst <= 0) { const dx = c.tx - c.x, dy = c.ty - c.y, d = Math.hypot(dx, dy) || 1; c.vx += (dx / d) * 45; c.vy += (dy / d) * 20; c.burst = rand(1, 2.2); }
              c.vx *= 1 - Math.min(1, 1.4 * dt); c.vy *= 1 - Math.min(1, 1.4 * dt);
            } else if (c.kind === "bottom") {
              walk(c, c.tx, c.cruise, dt);
              if (c.sp === "shrimp" && Math.random() < dt * 0.25) c.vx += c.face * 28;   // a tail flick backwards
            } else steer(c, c.tx, c.ty, c.cruise, dt, c.kind === "jelly" ? 0.5 : 1.1, c.kind === "jelly" ? 1 : 0.55);
            if (c.kind === "fish") c.vy += Math.sin(time * 0.9 + c.id) * 2.5 * dt;
          }
        } else if (c.mode === "hunt") {
          // Chase the nearest smallish fish; mouth to it is a meal, then off it goes.
          if (!c.prey || !cs.has(c.prey.id) || c.prey.mode !== "wander") c.prey = pickPrey(c);
          const prey = c.prey;
          if (!prey) { c.mode = "leave"; c.cruise = 34; }
          else {
            const mouthX = prey.x + (c.x > prey.x ? 1 : -1) * c.len * 0.42;
            steer(c, mouthX, prey.y, 46, dt, 1.4, 0.8);
            if (Math.hypot(mouthX - c.x, prey.y - c.y) < 12 || c.t > 25) {
              if (Math.hypot(mouthX - c.x, prey.y - c.y) < 12) {
                remove(prey);
                setSnap({ x: prey.x, y: Math.max(10, prey.y - 26), text: `Chomp! The orca ate a ${SPECIES[prey.sp].name.toLowerCase()}`, key: Date.now() });
                sync();
              }
              c.mode = "leave"; c.cruise = 34; c.prey = null;
            }
          }
        } else if (c.mode === "leave") {
          if (c.anchored) { if (c.grow <= 0.02) { remove(c); sync(); continue; } }
          else {
            if (hugsBed(c)) walk(c, W + 80, 12, dt); else steer(c, W + 80, c.y, Math.max(12, c.cruise), dt);
            if (c.x > W + c.len) { remove(c); sync(); continue; }
          }
        } else if (c.mode === "approach" && l) {
          const ignoring = c.outcome === "ignore" ? 16 : 0;
          let there: boolean;
          if (c.kind === "plant") {
            if (!hugsBed(c)) { c.vx += (Math.sign(l.x - c.x) * Math.min(10, Math.abs(l.x - c.x) * 2) - c.vx) * Math.min(1, 2 * dt); c.vy = (l.y - c.y) * 2; }
            else c.vx = 0;
            there = Math.abs(l.y - (l.target ?? l.y)) < 1.5 && (hugsBed(c) || Math.abs(l.x - c.x) < 4);
          } else if (c.kind === "bottom") {
            const tx = c.anchored ? c.x : l.x + c.side * (c.len * 0.42 + ignoring);
            if (!c.anchored) walk(c, tx, 16, dt);
            c.face = c.side;
            there = Math.abs(tx - c.x) < 1.5 && Math.abs(l.y - (l.target ?? l.y)) < 1.5;
          } else if (c.kind === "jelly") {
            steer(c, l.x + c.side * 4, l.y + 10, 10, dt, 0.8, 1);
            there = Math.hypot(l.x + c.side * 4 - c.x, l.y + 10 - c.y) < 6;
          } else {
            // Squid reach out with their arms, so they turn to face the lure arms-first.
            c.face = c.kind === "squid" ? -c.side : c.side;
            const tx = l.x + c.side * (c.len * 0.46 + ignoring), ty = l.y + c.slot * 12;
            steer(c, tx, ty, c.kind === "diver" ? 18 : 30, dt, 1.8);
            there = Math.hypot(tx - c.x, ty - c.y) < 3;
          }
          if (there || c.t > 9) {
            c.t = 0; c.vx = 0; c.vy = 0;
            if (c.kind === "jelly") {
              if (c.outcome === "hook") { say(c.hole, "Stung! Jellyfish −$1.00", "bad"); void recordCatch("jellyfish"); l.jig = 0.6; }
              else say(c.hole, "The jellyfish drifts by", "muted");
              flee(c, W, H);
            } else if (c.kind === "plant") {
              if (c.outcome === "hook") c.mode = "bite";
              else { say(c.hole, `The lure slipped off the ${SPECIES[c.sp].name.toLowerCase()}`, "muted"); release(c); c.mode = "wander"; c.vx = -rand(2, 4); }
            } else if (c.kind === "diver" && c.outcome !== "hook") { say(c.hole, "The diver waves at you", "muted"); flee(c, W, H); }
            else c.mode = c.outcome === "ignore" ? "sniff" : "bite";
          }
        } else if (c.mode === "sniff" && l) {
          if (c.t > 0.8) { say(c.hole, SNIFF[c.sp] ?? "Not interested", "muted"); flee(c, W, H); }
        } else if (c.mode === "bite" && l) {
          // Takes the lure and tugs it (or the lure catches in the fronds); a nibbler steals it, a hooked one waits to be reeled.
          if (c.slot === 0) l.tug = c.t < 0.8 ? Math.max(0, Math.sin(c.t * 30)) * (c.kind === "plant" ? 2 : 4) : 0;
          if (c.kind !== "plant" && !c.anchored) {
            c.x += (l.x + c.side * c.len * (c.kind === "bottom" ? 0.42 : 0.46) - c.x) * 0.3;
            if (!hugsBed(c)) c.y += (l.y + l.tug + c.slot * 12 - c.y) * 0.3;
          }
          if (c.outcome === "nibble" && c.t > 0.55) {
            say(c.hole, "Bit and got away with your lure!", "warn");
            loseLure();
            c.fast = true;
            const alone = l.takers.length === 1;
            flee(c, W, H);
            if (alone) { l.tug = 0; l.lowering = true; l.y = -6; }   // a fresh lure goes down
          }
        } else if (c.mode === "reel" && l) {
          l.y -= (c.kind === "diver" ? 50 : c.kind === "bottom" || c.kind === "plant" ? 75 : 60) * dt;
          const k = ease(Math.min(1, c.t / 0.45));
          const reach = c.kind === "bottom" || c.kind === "plant" ? tall(c) * 0.6 : c.len * 0.46;
          if (c.kind === "plant") {
            c.x += (l.x - c.x) * Math.min(1, 6 * dt);
            c.y += (l.y + tall(c) * 0.45 + c.slot * 16 - c.y) * Math.min(1, 8 * dt);
          } else {
            c.x = l.x + c.side * reach * (1 - k) + c.slot * 4;
            c.y = l.y + reach * k + c.slot * 18;
            pitch = 90 * c.face * k;
          }
          if (c.slot === 0) {
            const hooked = l.takers.filter((t) => t.mode === "reel");
            const lowest = Math.max(...hooked.map((t) => (t.kind === "plant" ? tall(t) : t.len) + t.slot * 18));
            if (l.y < -lowest) {
              hooked.forEach(remove);
              Object.assign(l, { reeling: false, lowering: true, y: -6, target: null, takers: [] });
              bus.dispatchEvent(new CustomEvent("catch", { detail: { hole: c.hole, species: hooked.map((t) => t.sp) } }));
              sync();
              continue;
            }
          }
        } else if (c.mode === "flee") {
          if (hugsBed(c)) walk(c, c.tx, 26, dt);
          else steer(c, c.tx, c.ty, c.kind === "jelly" ? 9 : c.kind === "diver" ? 26 : c.fast ? 75 : 36, dt, 2);
          if (c.t > 1.6) { c.mode = "wander"; c.fast = false; c.outcome = null; wanderTo(c, W, H); }
        }

        if (c.mode !== "bite" && c.mode !== "reel") {
          c.x += c.vx * dt; c.y += c.vy * dt;
          if (c.x < 22 && c.kind !== "plant") { c.x = 22; c.vx = Math.abs(c.vx); if (c.mode === "wander") c.tx = Math.max(c.tx, 90); }
          if (hugsBed(c)) c.y = onBed(c, H);
          else if (c.kind === "jelly") c.y = Math.min(bed - 30, c.y);
          else if (c.kind === "plant") c.y = Math.min(bed - 18, Math.max(20, c.y));
          else c.y = Math.min(bed - 10, Math.max(16, c.y));
          if (Math.abs(c.vx) > 2 && c.mode !== "approach" && c.kind !== "plant") c.face = c.vx < 0 ? 1 : -1;
          if (c.kind === "fish" || c.kind === "diver") pitch = Math.max(-18, Math.min(18, -c.face * Math.atan2(c.vy, Math.abs(c.vx) + 4) * 57.3));
        }
        draw(c, dt, pitch, H);
      }
    };

    const frame = (now: number) => {
      const dt = readGame().paused ? 0 : Math.min(0.05, (now - last) / 1000);
      last = now;
      if (dt > 0) step(dt);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  /** Hovering a creature shows its name, what it's worth (or why it isn't sold), and a fun fact. */
  const onMove = (e: { clientX: number; clientY: number }) => {
    const zr = zone.current?.getBoundingClientRect();
    if (!zr) return;
    const x = e.clientX - zr.left, y = e.clientY - zr.top;
    let best: Creature | null = null, area = Infinity;
    for (const c of school.current.values()) {
      const a = ART_SIZE[c.art], s = c.scale * (c.anchored ? c.grow : 1), w = (a.w * s) / 2 + 4, h = (a.h * s) / 2 + 4;
      const cy = c.anchored && c.mode !== "reel" ? zr.height - BED + 3 - a.h * s / 2 : c.y;
      if (Math.abs(x - c.x) < w && Math.abs(y - cy) < h && w * h < area) { best = c; area = w * h; }
    }
    const id = best?.id ?? null;
    setHover((h) => (id === null ? null : h && h.id === id && Math.abs(h.x - x) < 8 && Math.abs(h.y - y) < 8 ? h : { id, x, y }));
  };
  const tip = hover ? school.current.get(hover.id) : undefined;
  const tipLine = (c: Creature) => {
    const sp = SPECIES[c.sp];
    if (sp.ancient) return c.photographed ? `Ancient · photographed · ${sp.ancient.era}` : `Ancient · click to photograph for ${money(sp.ancient.reward)} · ${sp.ancient.era}`;
    if (c.kind === "diver") return "A person, diving. Hooking one brings the police.";
    if (c.kind === "jelly") return "Stings for $1 if it tangles your line";
    if (sp.predator) return "Apex predator · far too big to land";
    return `${c.kind === "plant" ? "Sea vegetable · " : ""}sells for ${money(priceAt(c.sp, gameNow()))} right now`;
  };

  /** Photograph an ancient visitor: once each, for a research grant. */
  const photo = (id: number) => {
    const c = school.current.get(id);
    if (!c || c.photographed || readGame().paused) return;
    c.photographed = true;
    c.el?.animate([{ filter: "brightness(3)" }, { filter: `brightness(${c.lit})` }], { duration: 500 });
    setSnap({ x: c.x, y: Math.max(10, c.y - 30), text: `Photo: ${SPECIES[c.sp].name} — ${SPECIES[c.sp].ancient!.era}`, key: Date.now() });
    void sight(c.sp);
  };
  const bind = (id: number) => (el: HTMLDivElement | null) => {
    const c = school.current.get(id);
    if (!c) return;
    c.el = el;
    c.part = Object.fromEntries(PARTS.map((n) => [n, el?.querySelector(`[data-${n}]`) ?? null]));
    c.sway = [...(el?.querySelectorAll("[data-sway]") ?? [])].map((part) => {
      const [px, py] = (part.getAttribute("data-pivot") ?? "0 0").split(" ").map(Number);
      return { el: part, px, py };
    });
  };

  return <div className={`full-bleed ${styles.water}`} style={RIG} data-open={open || undefined} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
    <div className={styles.rays} aria-hidden="true" />
    <div className={styles.underside} aria-hidden="true" />
    {open && <div className={styles.bed} aria-hidden="true" />}
    {open && g.panelOpen ? <Panels /> : <div />}
    <div ref={zone} className={styles.zone}>
      {HOLES.map((h, i) => i < holesOpen ? <span key={h.x} ref={(el) => { lures.current[i].line = el; }} className={styles.line} style={{ left: zoneX(h.x), height: 40 }} aria-hidden="true"><span className={styles.lure} /></span> : null)}
      {ids.map((id) => {
        const c = school.current.get(id);
        if (!c) return null;
        const a = ART_SIZE[c.art];
        const style = { width: a.w, height: a.h, transformOrigin: `${a.w / 2}px ${a.h / 2}px`, transform: "translate(-300px, 0)" };
        return c.ancient
          ? <div key={id} ref={bind(id)} className={`${styles.creature} ${styles.ancient}`} style={style} role="button" tabIndex={0}
            aria-label={`Photograph the ${SPECIES[c.sp].name}`} onClick={() => photo(id)} onKeyDown={(e) => { if (e.key === "Enter") photo(id); }}>
            <CreatureArt species={c.sp} />
          </div>
          : <div key={id} ref={bind(id)} className={styles.creature} aria-hidden="true" style={style}><CreatureArt species={c.sp} /></div>;
      })}
      {open && HOLES.map((h, i) => i < holesOpen ? <button key={h.x} type="button" className={styles.jigBtn} style={{ left: zoneX(h.x) - 30 }} onClick={() => jig.current?.(i)} aria-label={`Jig the lure at hole ${i + 1}`}>
        <span className={styles.holeNo}>{i + 1}</span>
      </button> : null)}
      {tip && hover && <div className={styles.tip} style={{ left: Math.max(4, Math.min(hover.x + 14, (zone.current?.clientWidth ?? 540) - 250)), top: Math.max(4, Math.min(hover.y + 14, (zone.current?.clientHeight ?? 86) - 74)) }}>
        <b>{SPECIES[tip.sp].name}</b><span className={styles.tipLine}>{tipLine(tip)}</span><span>{FACTS[tip.sp]}</span>
      </div>}
      {snap && <span key={snap.key} className={`${styles.say} ${styles.good}`} style={{ left: Math.min(Math.max(snap.x, 120), 420), top: snap.y }}>{snap.text}</span>}
      {Object.entries(labels).map(([hole, l]) => {
        const i = Number(hole);
        return <span key={l.key} className={`${styles.say} ${styles[l.tone]}`} style={{ left: zoneX(HOLES[i].x) - (i === 3 ? 40 : 0), top: open ? Math.max(26, Math.round(HOLES[i].depth * 230) - 20) : 8 }}>{l.text}</span>;
      })}
    </div>
    {!open && <button type="button" className={styles.dive} onClick={openLake} aria-label="Open the lake and start fishing">
      <span className={styles.diveHint}>Click the lake to fish</span>
    </button>}
  </div>;
}
