"use client";

import { useEffect, useRef, useState } from "react";
import { SPECIES, hookChance, pickSpecies, type Kind, type SpeciesId } from "@/lib/ice-fishing/game";
import { ART_SIZE, CreatureArt, LENGTH, artFor } from "./art";
import { HOLES, RIG, zoneX } from "./layout";
import { Panels } from "./Panels";
import { bucketRoom, bus, ensureLoaded, readGame, recordCatch, reserveSlot, useGame } from "./store";
import styles from "./ice-fishing.module.css";

/**
 * The water under the ice. Creatures live between the shack and the right
 * edge: fish swim with a bending body, crabs and lobsters walk the lake bed,
 * jellyfish pulse, seaweed and sea grapes grow on the bed beside the lines,
 * sea lettuce drifts. Plants only (vegetarian play) leaves the animals alone. Clicking a line jigs its lure; the nearest creature in
 * reach decides on the spot — hooked (about half the time), steals the bait,
 * or isn't fooled — and shows it when it gets there. Hooked catches are
 * reeled up through the hole and handed to the header on the bus.
 */
type Mode = "wander" | "approach" | "sniff" | "bite" | "flee" | "reel" | "leave";
type Outcome = "hook" | "nibble" | "ignore";
interface Creature {
  id: number; sp: SpeciesId; kind: Kind; art: keyof typeof ART_SIZE; len: number; scale: number;
  x: number; y: number; vx: number; vy: number; face: number; faceS: number; phase: number;
  mode: Mode; t: number; tx: number; ty: number; cruise: number; retarget: number; life: number;
  hole: number; side: number; outcome: Outcome | null; fast: boolean; lit: number;
  el: HTMLDivElement | null; rear: Element | null; tail: Element | null; legsA: Element | null; legsB: Element | null;
  claws: Element | null; bell: Element | null; tentacles: Element | null;
  /** Plants: rooted on the bed or drifting, how grown in they are (0–1), and their swaying parts. */
  anchored: boolean; grow: number; sway: { el: Element; px: number; py: number }[]; sheet: Element | null;
}
interface Lure { x: number; base: number; y: number; target: number | null; jig: number; tug: number; busy: boolean; reeling: boolean; lowering: boolean; line: HTMLSpanElement | null }
interface Label { text: string; tone: "good" | "bad" | "warn" | "muted"; key: number }

/** How close (px) a creature must be to notice a jig. */
const REACH = 110;
const BED = 12;
const SNIFF: Partial<Record<SpeciesId, string>> = {
  trout: "The trout isn't fooled", pike: "The pike just stares", walleye: "The walleye swims on", crab: "The crab walks off", lobster: "The lobster isn't hungry",
};
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const ease = (k: number) => k * k * (3 - 2 * k);
let labelKey = 0;

export function IceFishingWater() {
  const g = useGame();
  const holesOpen = g.player?.holes ?? 1;
  const zone = useRef<HTMLDivElement>(null);
  const school = useRef(new Map<number, Creature>());
  const lures = useRef<Lure[]>(HOLES.map((h) => ({ x: zoneX(h.x), base: h.lure, y: h.lure, target: null, jig: 0, tug: 0, busy: false, reeling: false, lowering: false, line: null })));
  const jig = useRef<((hole: number) => void) | null>(null);
  const [ids, setIds] = useState<number[]>([]);
  const [labels, setLabels] = useState<Record<number, Label>>({});

  useEffect(() => {
    void ensureLoaded();
    let raf = 0, last = performance.now(), time = 0, nextId = 0, spawnIn = 0.3;
    const cs = school.current, ls = lures.current;
    const say = (hole: number, text: string, tone: Label["tone"]) => setLabels((l) => ({ ...l, [hole]: { text, tone, key: ++labelKey } }));
    const size = () => ({ W: zone.current?.clientWidth ?? 480, H: zone.current?.clientHeight ?? 178 });
    const tall = (c: Creature) => ART_SIZE[c.art].h * c.scale * (c.kind === "plant" ? c.grow : 1);
    const onBed = (c: Creature, H: number) => H - BED - tall(c) / 2 + 2;
    /** Where a rooted plant's base sits. */
    const root = (H: number) => H - BED + 3;

    const spawn = (W: number, H: number, shack: number, plantsOnly: boolean) => {
      const sp = pickSpecies(shack, Math.random(), plantsOnly), kind = SPECIES[sp].kind, art = artFor(sp), len = rand(...LENGTH[sp]), bed = H - BED;
      const c: Creature = {
        id: ++nextId, sp, kind, art, len, scale: len / ART_SIZE[art].w, x: W + len, y: 0, vx: -10, vy: 0, face: 1, faceS: 1,
        phase: rand(0, 6), mode: "wander", t: 0, tx: rand(W * 0.3, W - 30), ty: 0, cruise: 12, retarget: 5, life: rand(45, 110),
        hole: -1, side: 1, outcome: null, fast: false, lit: -1, el: null, rear: null, tail: null, legsA: null, legsB: null, claws: null, bell: null, tentacles: null,
        anchored: !!SPECIES[sp].anchored, grow: 1, sway: [], sheet: null,
      };
      if (kind === "plant") {
        c.life = rand(90, 180); c.vx = 0;
        if (c.anchored) {
          // Grows in on the bed beside an open line, so a single hole can still reach it.
          const l = ls[Math.floor(Math.random() * (readGame().player?.holes ?? 1))];
          c.x = Math.min(W - 20, Math.max(24, l.x + rand(-34, 34))); c.grow = 0; c.y = root(H);
        } else { c.y = rand(30, bed - 40); c.vx = -6; }
      }
      else if (kind === "bottom") c.y = onBed(c, H);
      else if (kind === "jelly") { c.x = rand(W * 0.35, W - 30); c.y = -30; c.vx = 0; c.vy = 8; }
      else c.y = rand(28, bed - 30);
      c.ty = kind === "jelly" ? rand(30, bed - 50) : c.y;
      cs.set(c.id, c);
      setIds([...cs.keys()]);
    };
    const remove = (c: Creature) => { cs.delete(c.id); setIds([...cs.keys()]); };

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
      const bed = H - BED;
      c.retarget = rand(4, 10);
      if (c.kind === "plant") { c.retarget = rand(8, 14); c.tx = rand(20, W - 20); c.ty = rand(28, bed - 36); c.cruise = rand(3, 5); return; }
      if (c.kind === "bottom") { c.tx = rand(30, W - 20); c.cruise = Math.random() < 0.35 ? 0 : rand(6, 12); }
      else if (c.kind === "jelly") { c.tx = rand(20, W - 20); c.ty = rand(24, bed - 44); c.cruise = rand(4, 7); }
      else { c.tx = rand(30, W - 25); c.ty = rand(26, bed - 24); c.cruise = Math.random() < 0.25 ? 4 : rand(12, 24); }
      // Curious about the lures: half the time the next stop is near an open line.
      if (c.kind !== "jelly" && Math.random() < 0.5) {
        const open = readGame().player?.holes ?? 1, l = ls[Math.floor(Math.random() * open)];
        c.tx = Math.min(W - 25, Math.max(30, l.x + rand(-60, 60)));
      }
    };
    /** Leave the lure: the line is free again and the creature swims off before wandering. */
    const flee = (c: Creature, W: number, H: number) => {
      const l = ls[c.hole];
      c.mode = "flee"; c.t = 0;
      c.tx = Math.min(W - 20, Math.max(30, l.x + c.side * rand(110, 190)));
      c.ty = c.kind === "bottom" ? c.y : rand(26, H - BED - 30);
      l.busy = false; l.target = null; c.hole = -1;
    };

    jig.current = (hole) => {
      const game = readGame(), l = ls[hole];
      if (game.status !== "ready") return say(hole, game.status === "error" ? "Can't reach your record" : "Loading your record…", "muted");
      if (game.paused) return say(hole, "Paused — press Resume", "muted");
      if (l.busy) return say(hole, "This line is busy", "muted");
      l.jig = 0.7;
      bus.dispatchEvent(new CustomEvent("jig", { detail: hole }));
      const plantsOnly = game.player?.plantsOnly ?? false;
      let best: Creature | null = null, bestD = REACH;
      for (const c of cs.values()) {
        if (c.mode !== "wander" || (c.kind === "plant" && c.grow < 0.6)) continue;
        // Plants only: fish, crabs and lobsters are left alone (a drifting jellyfish can still sting).
        if (plantsOnly && c.kind !== "plant" && c.kind !== "jelly") continue;
        const dx = Math.abs(c.x - l.x);
        const d = c.kind === "bottom" ? dx : c.anchored ? (dx < 45 ? dx : Infinity) : Math.hypot(c.x - l.x, c.y - l.base);
        if (d < bestD) { best = c; bestD = d; }
      }
      if (!best) return say(hole, plantsOnly ? "No sea vegetables near this lure" : "Nothing near this lure", "muted");
      if (best.kind !== "jelly" && bucketRoom() <= 0) return say(hole, "Bucket full — click it to ship", "warn");
      const roll = Math.random();
      if (best.kind === "jelly") best.outcome = roll < 0.6 ? "hook" : "ignore";
      else {
        const p = hookChance(best.sp, game.player?.shack ?? 1);
        best.outcome = roll < p ? "hook" : best.kind === "plant" || roll < p + (1 - p) / 2 ? "ignore" : "nibble";
      }
      if (best.outcome === "hook" && best.kind !== "jelly") reserveSlot();
      best.mode = "approach"; best.t = 0; best.hole = hole; best.side = best.x >= l.x ? 1 : -1;
      l.busy = true;
      if (best.kind === "bottom") l.target = size().H - BED - 4;
      // A rooted plant snags on its upper fronds; a drifting one where it floats.
      if (best.kind === "plant") l.target = best.anchored ? root(size().H) - tall(best) * 0.75 : best.y;
    };

    const draw = (c: Creature, dt: number, pitch: number, H: number) => {
      const art = ART_SIZE[c.art], speed = Math.hypot(c.vx, c.vy), struggling = c.mode === "bite" || c.mode === "reel";
      let yaw = 0;
      if (c.kind === "fish") {
        // The swim: tail beat quickens with speed and the body bends in a wave from head to tail.
        const beat = struggling ? 7 : 1.1 + speed * 0.09, amp = struggling ? 30 : 7 + Math.min(16, speed * 0.6);
        c.phase += dt * beat * Math.PI * 2;
        yaw = Math.sin(c.phase - 2.2) * amp * (struggling ? 0.4 : 0.12);
        c.rear?.setAttribute("transform", `rotate(${(Math.sin(c.phase - 1.1) * amp * 0.38).toFixed(2)} 23 10)`);
        c.tail?.setAttribute("transform", `rotate(${(Math.sin(c.phase) * amp).toFixed(2)} 35.5 10)`);
      } else if (c.kind === "bottom") {
        const moving = speed > 1 || struggling;
        c.phase += dt * (struggling ? 5 : moving ? 1.5 + speed * 0.25 : 0.25) * Math.PI * 2;
        const leg = Math.sin(c.phase) * (moving ? 14 : 3);
        const [ax, ay, bx, by, kx, ky] = c.art === "crab" ? [12, 14, 24, 14, 18, 10] : [20, 15, 24, 15, 14, 12];
        c.legsA?.setAttribute("transform", `rotate(${leg.toFixed(2)} ${ax} ${ay})`);
        c.legsB?.setAttribute("transform", `rotate(${(-leg).toFixed(2)} ${bx} ${by})`);
        c.claws?.setAttribute("transform", `rotate(${(Math.sin(c.phase * 0.5) * (struggling ? 14 : 5)).toFixed(2)} ${kx} ${ky})`);
        if (struggling) yaw = Math.sin(c.phase) * 8;
      } else if (c.kind === "plant") {
        c.phase += dt * 0.55 * Math.PI * 2;
        const lean = (c.mode === "approach" || c.mode === "bite") && c.hole >= 0 ? Math.sign(ls[c.hole].x - c.x) * 9 : 0;
        c.sway.forEach((s, i) => s.el.setAttribute("transform", `rotate(${(Math.sin(c.phase + i * 0.9) * (c.art === "grapes" ? 3 : 6) + lean).toFixed(2)} ${s.px} ${s.py})`));
        if (c.sheet) {
          c.sheet.setAttribute("transform", `translate(16 9) skewX(${(Math.sin(c.phase) * 10).toFixed(2)}) scale(1 ${(1 + Math.sin(c.phase * 1.3) * 0.12).toFixed(3)}) translate(-16 -9)`);
          yaw = Math.sin(c.phase * 0.5) * 12;
        }
        if (c.anchored) c.grow = c.mode === "leave" ? Math.max(0, c.grow - dt / 2) : Math.min(1, c.grow + dt / 2);
      } else {
        c.phase += dt * 0.9 * Math.PI * 2;
        const pulse = Math.sin(c.phase);
        c.bell?.setAttribute("transform", `translate(13 8) scale(${(1 + pulse * 0.08).toFixed(3)} ${(1 - pulse * 0.1).toFixed(3)}) translate(-13 -8)`);
        c.tentacles?.setAttribute("transform", `rotate(${(Math.sin(c.phase - 1) * 6).toFixed(2)} 13 13)`);
        if (c.mode === "wander" || c.mode === "flee") c.vy -= Math.max(0, Math.cos(c.phase)) * 10 * dt;
      }
      if (c.kind !== "jelly" && c.kind !== "plant") c.faceS += (c.face - c.faceS) * Math.min(1, 5 * dt);
      if (!c.el) return;
      const drawn = c.scale * (c.kind === "plant" ? Math.max(0.01, c.grow) : 1);
      // A rooted plant keeps its base on the bed while it grows in or wilts.
      const y = c.anchored && c.mode !== "reel" ? root(H) - (art.h * drawn) / 2 : c.y;
      c.el.style.transform = `translate(${(c.x - art.w / 2).toFixed(1)}px, ${(y - art.h / 2).toFixed(1)}px) rotate(${(pitch + yaw).toFixed(2)}deg) scale(${(c.faceS * drawn).toFixed(3)}, ${drawn.toFixed(3)})`;
      const lit = Math.max(0.62, Math.round((1.05 - (Math.max(0, y) / H) * 0.55) * 50) / 50);
      if (lit !== c.lit) { c.lit = lit; c.el.style.filter = `brightness(${lit})`; }
    };

    const step = (dt: number) => {
      const game = readGame();
      time += dt;
      const { W, H } = size(), bed = H - BED;
      spawnIn -= dt;
      if (cs.size < 3 + Math.floor((game.player?.holes ?? 1) / 2) && spawnIn <= 0) { spawn(W, H, game.player?.shack ?? 1, game.player?.plantsOnly ?? false); spawnIn = rand(2, 6); }

      ls.forEach((l, i) => {
        if (!l.reeling) {
          const goal = l.target ?? l.base, dy = goal - l.y;
          if (Math.abs(dy) > 0.6) l.y += Math.sign(dy) * Math.min(Math.abs(dy), 55 * dt);
          else if (l.lowering) { l.lowering = false; l.busy = false; }
        }
        l.jig = Math.max(0, l.jig - dt);
        const shake = l.jig > 0 ? Math.sin(l.jig * 40) * 5 : !l.busy ? Math.sin(time * 2.2 + i * 1.7) * 3 : 0;
        if (l.line) l.line.style.height = `${Math.max(0, l.y + shake + l.tug)}px`;
      });

      for (const c of cs.values()) {
        c.t += dt;
        const l = c.hole >= 0 ? ls[c.hole] : null;
        let pitch = 0;
        if (c.mode === "wander") {
          c.life -= dt; c.retarget -= dt;
          if (c.life <= 0) { c.mode = "leave"; c.cruise = Math.max(c.cruise, 10); }
          else if (c.kind === "plant") {
            if (!c.anchored) { if (c.retarget <= 0) wanderTo(c, W, H); steer(c, c.tx, c.ty, c.cruise, dt, 0.4, 1); }
          } else {
            const arrived = c.kind === "bottom" ? Math.abs(c.tx - c.x) < 4 && c.retarget < 3 : Math.hypot(c.tx - c.x, c.ty - c.y) < 10;
            if (c.retarget <= 0 || arrived) wanderTo(c, W, H);
            if (c.kind === "bottom") walk(c, c.tx, c.cruise, dt);
            else steer(c, c.tx, c.ty, c.cruise, dt, c.kind === "jelly" ? 0.5 : 1.1, c.kind === "jelly" ? 1 : 0.55);
            if (c.kind === "fish") c.vy += Math.sin(time * 0.9 + c.id) * 2.5 * dt;
          }
        } else if (c.mode === "leave") {
          if (c.anchored) { if (c.grow <= 0.02) { remove(c); continue; } }
          else {
            if (c.kind === "bottom") walk(c, W + 80, 12, dt); else steer(c, W + 80, c.y, Math.max(12, c.cruise), dt);
            if (c.x > W + c.len) { remove(c); continue; }
          }
        } else if (c.mode === "approach" && l && c.kind === "plant") {
          // The lure goes to the plant (a drifting one also floats in to the line), then snags or slips off.
          if (!c.anchored) { c.vx += (Math.sign(l.x - c.x) * Math.min(10, Math.abs(l.x - c.x) * 2) - c.vx) * Math.min(1, 2 * dt); c.vy += (l.y - c.y) * Math.min(1, 2 * dt) - c.vy * Math.min(1, 2 * dt); }
          const there = Math.abs(l.y - (l.target ?? l.y)) < 1.5 && (c.anchored || Math.abs(l.x - c.x) < 4);
          if (there || c.t > 9) {
            c.t = 0; c.vx = 0; c.vy = 0;
            if (c.outcome === "hook") c.mode = "bite";
            else { say(c.hole, `The lure slipped off the ${SPECIES[c.sp].name.toLowerCase()}`, "muted"); l.busy = false; l.target = null; c.hole = -1; c.mode = "wander"; }
          }
        } else if (c.mode === "approach" && l) {
          const tx = l.x + c.side * (c.len * (c.kind === "bottom" ? 0.42 : 0.46) + (c.outcome === "ignore" ? 16 : 0));
          c.face = c.side;
          let there: boolean;
          if (c.kind === "bottom") { walk(c, tx, 16, dt); there = Math.abs(tx - c.x) < 1.5 && Math.abs(l.y - (l.target ?? l.y)) < 1.5; }
          else if (c.kind === "jelly") { steer(c, l.x + c.side * 4, l.y + 10, 10, dt, 0.8, 1); there = Math.hypot(l.x + c.side * 4 - c.x, l.y + 10 - c.y) < 6; }
          else { steer(c, tx, l.y, 30, dt, 1.8); there = Math.hypot(tx - c.x, l.y - c.y) < 2.5; }
          if (there || c.t > 9) {
            c.t = 0; c.vx = 0; c.vy = 0;
            if (c.kind === "jelly") {
              if (c.outcome === "hook") { say(c.hole, "Stung! Jellyfish −$1.00", "bad"); recordCatch("jellyfish"); l.jig = 0.6; }
              else say(c.hole, "The jellyfish drifts by", "muted");
              flee(c, W, H);
            } else c.mode = c.outcome === "ignore" ? "sniff" : "bite";
          }
        } else if (c.mode === "sniff" && l) {
          if (c.t > 0.8) { say(c.hole, SNIFF[c.sp] ?? "Not interested", "muted"); flee(c, W, H); }
        } else if (c.mode === "bite" && l) {
          // Takes the lure and tugs it (or the lure catches in the fronds); a nibbler lets go, a hooked one is reeled in.
          l.tug = c.t < 0.8 ? Math.max(0, Math.sin(c.t * 30)) * (c.kind === "plant" ? 2 : 4) : 0;
          if (c.kind !== "plant") {
            c.x += (l.x + c.side * c.len * (c.kind === "bottom" ? 0.42 : 0.46) - c.x) * 0.3;
            if (c.kind !== "bottom") c.y += (l.y + l.tug - c.y) * 0.3;
          }
          if (c.outcome === "nibble" && c.t > 0.55) { l.tug = 0; say(c.hole, "Bit and got away!", "warn"); c.fast = true; flee(c, W, H); }
          else if (c.outcome === "hook" && c.t > (c.kind === "plant" ? 0.5 : 0.9)) {
            l.tug = 0; l.reeling = true; c.mode = "reel"; c.t = 0;
            if (c.anchored) c.y = root(H) - tall(c) / 2;
            say(c.hole, `${c.kind === "plant" ? "Snagged" : "Hooked"}! ${SPECIES[c.sp].name}`, "good");
          }
        } else if (c.mode === "reel" && l) {
          l.y -= (c.kind === "bottom" || c.kind === "plant" ? 75 : 60) * dt;
          const k = ease(Math.min(1, c.t / 0.45));
          if (c.kind === "plant") {
            // Comes up hanging from the lure.
            c.x += (l.x - c.x) * Math.min(1, 6 * dt);
            c.y += (l.y + tall(c) * 0.45 - c.y) * Math.min(1, 8 * dt);
          } else {
            const reach = c.kind === "bottom" ? tall(c) * 0.6 : c.len * 0.46;
            c.x = l.x + c.side * reach * (1 - k);
            c.y = l.y + reach * k;
            pitch = 90 * c.face * k;
          }
          if (l.y < -(c.kind === "plant" ? tall(c) : c.len * 0.8)) {
            const hole = c.hole;
            remove(c);
            Object.assign(l, { reeling: false, lowering: true, y: -6, target: null });
            bus.dispatchEvent(new CustomEvent("catch", { detail: { hole, species: c.sp } }));
            continue;
          }
        } else if (c.mode === "flee") {
          if (c.kind === "bottom") walk(c, c.tx, 26, dt);
          else steer(c, c.tx, c.ty, c.kind === "jelly" ? 9 : c.fast ? 75 : 36, dt, 2);
          if (c.t > 1.6) { c.mode = "wander"; c.fast = false; c.outcome = null; wanderTo(c, W, H); }
        }

        if (c.mode !== "bite" && c.mode !== "reel") {
          c.x += c.vx * dt; c.y += c.vy * dt;
          if (c.x < 22) { c.x = 22; c.vx = Math.abs(c.vx); if (c.mode === "wander") c.tx = Math.max(c.tx, 90); }
          if (c.kind === "bottom") c.y = onBed(c, H);
          else if (c.kind === "fish") c.y = Math.min(bed - 10, Math.max(16, c.y));
          else if (c.kind === "plant") { if (c.anchored) c.y = root(H); else c.y = Math.min(bed - 18, Math.max(20, c.y)); }
          else c.y = Math.min(bed - 30, c.y);
          if (Math.abs(c.vx) > 2 && c.mode !== "approach") c.face = c.vx < 0 ? 1 : -1;
          if (c.kind === "fish") pitch = Math.max(-18, Math.min(18, -c.face * Math.atan2(c.vy, Math.abs(c.vx) + 4) * 57.3));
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

  const bind = (id: number) => (el: HTMLDivElement | null) => {
    const c = school.current.get(id);
    if (!c) return;
    const q = (s: string) => el?.querySelector(s) ?? null;
    const sway = [...(el?.querySelectorAll("[data-sway]") ?? [])].map((part) => {
      const [px, py] = (part.getAttribute("data-pivot") ?? "0 0").split(" ").map(Number);
      return { el: part, px, py };
    });
    Object.assign(c, { el, sway, sheet: q("[data-sheet]"), rear: q("[data-rear]"), tail: q("[data-tail]"), legsA: q("[data-legs-a]"), legsB: q("[data-legs-b]"), claws: q("[data-claws]"), bell: q("[data-bell]"), tentacles: q("[data-tentacles]") });
  };

  return <div className={`full-bleed ${styles.water}`} style={RIG}>
    <div className={styles.rays} aria-hidden="true" />
    <div className={styles.underside} aria-hidden="true" />
    <div className={styles.bed} aria-hidden="true" />
    <Panels />
    <div ref={zone} className={styles.zone}>
      {HOLES.map((h, i) => i < holesOpen ? <span key={h.x} ref={(el) => { lures.current[i].line = el; }} className={styles.line} style={{ left: zoneX(h.x), height: h.lure }} aria-hidden="true"><span className={styles.lure} /></span> : null)}
      {ids.map((id) => {
        const c = school.current.get(id);
        if (!c) return null;
        const a = ART_SIZE[c.art];
        return <div key={id} ref={bind(id)} className={styles.creature} aria-hidden="true"
          style={{ width: a.w, height: a.h, transformOrigin: `${a.w / 2}px ${a.h / 2}px`, transform: "translate(-300px, 0)" }}>
          <CreatureArt species={c.sp} />
        </div>;
      })}
      {HOLES.map((h, i) => i < holesOpen ? <button key={h.x} type="button" className={styles.jigBtn} style={{ left: zoneX(h.x) - 30 }} onClick={() => jig.current?.(i)} aria-label={`Jig the lure at hole ${i + 1}`}>
        <span className={styles.holeNo}>{i + 1}</span>
      </button> : null)}
      {Object.entries(labels).map(([hole, l]) => {
        const i = Number(hole);
        return <span key={l.key} className={`${styles.say} ${styles[l.tone]}`} style={{ left: zoneX(HOLES[i].x) - (i === 3 ? 40 : 0), top: Math.max(26, HOLES[i].lure - 34) }}>{l.text}</span>;
      })}
    </div>
  </div>;
}
