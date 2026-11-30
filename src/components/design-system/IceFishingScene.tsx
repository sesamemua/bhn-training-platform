"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import styles from "./ice-fishing.module.css";

/**
 * Ice-fishing hero for the staff home page. <IceFishingSky> paints the header:
 * a frozen lake at dusk, a shack with a smoking chimney, an auger and drill on
 * the ice, three anglers and two catch buckets. <IceFishingWater> sits directly
 * under the header: the two lines carry on down through the ice, a few perch
 * wander between the shack and the right edge, and now and then one takes a
 * lure, is reeled up the line, and comes out of the hole into a bucket.
 */

// Average gap between catches. ponytail: 3 s for preview; the agreed target is one per 5 minutes (300_000).
const CATCH_MEAN_MS = 3_000;
const POPULATION = 3;
const WATER_H = 170;
// Clear of the snowfall's Pause button (bottom-right of the header).
const RIG: CSSProperties = { ["--rig-right" as string]: "max(136px, 9%)" };

/** Scene SVG is 480 wide, the shack starts at x 38: the fish zone below spans x 38→480 plus the right gutter. */
const HOLES = [
  { x: 285, tipY: 54, bucket: 225, lure: 66 },
  { x: 396, tipY: 46, bucket: 455, lure: 106 },
] as const;
const zoneX = (sceneX: number) => sceneX - 38;

/** Header and water are separate DOM branches; a catch in the water starts the landing in the header. */
const catchBus = new EventTarget();
const expo = (meanS: number) => -Math.log(1 - Math.random()) * meanS;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);

function useReducedMotion() {
  return useSyncExternalStore(
    (on) => { const mq = window.matchMedia("(prefers-reduced-motion: reduce)"); mq.addEventListener("change", on); return () => mq.removeEventListener("change", on); },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true,
  );
}

function Angler({ x, color, seated = false, hand }: { x: number; color: string; seated?: boolean; hand: [number, number] }) {
  const top = seated ? 51 : 49;
  const shoulder: [number, number] = [x + (hand[0] > x ? 4 : -4), top + 7];
  return <g>
    {seated ? <>
      <rect x={x - 7} y={70} width={14} height={12} rx={1.5} fill="#dfe5ea" stroke="#9aa7b2" strokeWidth={0.6} />
      <rect x={x} y={66} width={11} height={4.5} rx={2} fill="#1d2630" />
      <rect x={x + 8} y={68} width={4} height={14} fill="#1d2630" />
    </> : <>
      <rect x={x - 5} y={70} width={4} height={12} fill="#1d2630" />
      <rect x={x + 1} y={70} width={4} height={12} fill="#1d2630" />
    </>}
    <path d={`M${x - 8} ${seated ? 71 : 73}Q${x - 9} ${top + 4} ${x} ${top}Q${x + 9} ${top + 4} ${x + 8} ${seated ? 71 : 73}Z`} fill={color} />
    <line x1={shoulder[0]} y1={shoulder[1]} x2={hand[0]} y2={hand[1]} stroke={color} strokeWidth={3.2} strokeLinecap="round" />
    <circle cx={x} cy={top - 5} r={6} fill={color} />
    <circle cx={x + (hand[0] > x ? 1 : -1)} cy={top - 5} r={4.2} fill="#ece4d5" />
    <circle cx={x + (hand[0] > x ? 1.5 : -1.5)} cy={top - 5} r={2.7} fill="#c39276" />
  </g>;
}

function Bucket({ x, fish }: { x: number; fish: number }) {
  return <g>
    {Array.from({ length: Math.min(fish, 3) }, (_, i) => {
      const cx = x - 3 + i * 3;
      return <polygon key={i} fill="#b39d55" points={`${cx - 0.8},71 ${cx + 0.8},71 ${cx + 0.6},67.6 ${cx + 2.8},65 ${cx},66.4 ${cx - 2.8},65 ${cx - 0.6},67.6`} />;
    })}
    <rect x={x - 6} y={71} width={12} height={11} rx={1.5} fill="#3f6f99" />
    <rect x={x - 6.8} y={70} width={13.6} height={2.2} rx={1} fill="#5d8db8" />
  </g>;
}

export function IceFishingSky() {
  const [caught, setCaught] = useState([0, 0]);
  const lines = [useRef<SVGLineElement>(null), useRef<SVGLineElement>(null)];
  const hooked = [useRef<SVGGElement>(null), useRef<SVGGElement>(null)];

  // A landing: up out of the hole to under the rod tip, swung over the angler, dropped in the bucket.
  useEffect(() => {
    const active = new Map<number, number>();  // hole → start time
    let raf = 0;
    const frame = (now: number) => {
      active.forEach((start, h) => {
        const hole = HOLES[h], line = lines[h].current, g = hooked[h].current;
        if (!line || !g) return;
        const p = (now - start) / 2400;
        let x: number, y: number;
        if (p < 0.3) { x = hole.x; y = lerp(86, hole.tipY + 12, ease(p / 0.3)); }
        else if (p < 0.85) {
          const k = ease((p - 0.3) / 0.55), cx = (hole.x + hole.bucket) / 2, cy = hole.tipY - 60;
          x = (1 - k) ** 2 * hole.x + 2 * (1 - k) * k * cx + k * k * hole.bucket;
          y = (1 - k) ** 2 * (hole.tipY + 12) + 2 * (1 - k) * k * cy + k * k * 58;
        } else { x = hole.bucket; y = lerp(58, 76, Math.min(1, (p - 0.85) / 0.15)); }
        const unhooked = p >= 0.85;
        line.setAttribute("x2", String(unhooked ? hole.x : x));
        line.setAttribute("y2", String(unhooked ? 84 : y));
        g.setAttribute("transform", `translate(${x} ${y}) rotate(${Math.sin(now / 45) * (unhooked ? 6 : 20)})`);
        g.style.opacity = p >= 1 ? "0" : "1";
        if (p >= 1) { active.delete(h); setCaught((c) => c.map((n, i) => (i === h ? n + 1 : n))); }
      });
      raf = active.size ? requestAnimationFrame(frame) : 0;
    };
    const onCatch = (e: Event) => {
      const h = (e as CustomEvent<number>).detail;
      if (active.has(h)) return;
      active.set(h, performance.now());
      if (!raf) raf = requestAnimationFrame(frame);
    };
    catchBus.addEventListener("catch", onCatch);
    return () => { catchBus.removeEventListener("catch", onCatch); cancelAnimationFrame(raf); };
  }, []); // refs are stable

  return <div className={styles.sky} style={RIG} aria-hidden="true">
    <div className={styles.stars} />
    <div className={styles.shore}>
      <svg viewBox="0 0 1200 26" preserveAspectRatio="none" fill="currentColor">
        <path d="M0 26V18l20-6 8 4 14-12 10 10 16-7 12 8 18-11 12 9 20-5 14 6 22-10 10 7 26-6 18 8 14-9 20 7 16-5 24 8 12-10 18 9 20-4 16 6 22-8 14 7 18-12 12 10 24-5 16 6 20-9 14 8 22-4 18 6 12-11 20 9 16-5 24 7 14-8 18 6 22-10 12 8 20-4 16 6 24-9 14 7 18-5 20 8 16-11 12 9 22-6 18 7 14-8 20 6 24-5 16 7 12-10 22 9 18-4 14 6 20-8 16 7 24-11 12 9 18-5 22 7 14-6 20 5 16-9 18 8 24-4 12 6 20-10 16 8 22-5 14 6 18-7 20 8 16-4 24 6 12-9 18 7 22-3 16 4V26Z" />
      </svg>
    </div>
    <div className={styles.ice} />
    <svg className={styles.camp} viewBox="0 0 480 96">
      {/* Shack, chimney, smoke */}
      <rect x={88} y={24} width={7} height={18} fill="#3a2a26" />
      {[0, 2, 4].map((d) => <circle key={d} className={styles.smoke} cx={91.5} cy={20} r={4} style={{ animationDelay: `${d}s` }} />)}
      <rect x={44} y={46} width={60} height={36} fill="#7a3324" />
      <polygon points="38,48 74,28 110,48" fill="#2a1b18" />
      <polyline points="38,47 74,27 110,47" fill="none" stroke="#eef4f9" strokeWidth={2.4} strokeLinejoin="round" />
      <rect x={52} y={56} width={13} height={10} fill="#f6b44c" />
      <rect x={52} y={56} width={13} height={10} fill="none" stroke="#3a1a12" strokeWidth={1.2} />
      <rect x={78} y={58} width={15} height={24} fill="#5a2418" />
      <circle cx={90} cy={70} r={1} fill="#e8c27a" />
      {/* Holes */}
      {HOLES.map((h) => <g key={h.x}>
        <ellipse cx={h.x} cy={84} rx={12} ry={3.6} fill="#f1f6fa" />
        <ellipse cx={h.x} cy={84} rx={8.5} ry={2.5} fill="#0d2232" />
      </g>)}
      {/* Auger with its drill, lying on the ice */}
      <polyline points="330,79 334,86 338,79 342,86 346,79 350,86 354,79 358,86 362,79 366,86 370,79" fill="none" stroke="#b9c3cb" strokeWidth={1.3} />
      <line x1={322} y1={82.5} x2={372} y2={82.5} stroke="#8d989f" strokeWidth={2} />
      <polygon points="371,78.5 377,82.5 371,86.5" fill="#6f7a82" />
      <rect x={302} y={79} width={18} height={7} rx={2} fill="#2b3640" />
      <rect x={319} y={80.5} width={4} height={4} fill="#8a949c" />
      <rect x={307} y={85} width={5.5} height={6} fill="#2b3640" />
      <rect x={305} y={90} width={10} height={3} rx={1} fill="#e8b524" />
      {/* Anglers and rods */}
      <Angler x={200} color="#d9a531" hand={[207, 60]} />
      <line x1={205} y1={63} x2={214} y2={30} stroke="#16191c" strokeWidth={1.4} />
      <Angler x={248} color="#d2552c" seated hand={[259, 62]} />
      <line x1={257} y1={64} x2={285} y2={54} stroke="#16191c" strokeWidth={1.4} />
      <Angler x={432} color="#b8382f" hand={[423, 60]} />
      <line x1={425} y1={62} x2={396} y2={46} stroke="#16191c" strokeWidth={1.4} />
      {/* Fishing lines, the fish on the hook, then the buckets in front of it */}
      {HOLES.map((h, i) => <line key={h.x} ref={lines[i]} x1={h.x} y1={h.tipY} x2={h.x} y2={84} stroke="#eef4f9" strokeWidth={0.6} />)}
      {HOLES.map((h, i) => <g key={h.x} ref={hooked[i]} style={{ opacity: 0 }}>
        <path d="M0 0C2.6 1.5 2.6 7 0 9.6-2.6 7-2.6 1.5 0 0ZM0 9 2.8 13.2 0 12-2.8 13.2Z" fill="#c2a752" />
        <path d="M-1.8 3.5h3.6M-2 6h4" stroke="#5d6437" strokeWidth={0.8} />
      </g>)}
      {HOLES.map((h, i) => <Bucket key={h.x} x={h.bucket} fish={caught[i]} />)}
    </svg>
  </div>;
}

type Mode = "wander" | "approach" | "bite" | "reel";
interface Fish {
  id: number; x: number; y: number; vx: number; vy: number; len: number;
  face: number; faceS: number; phase: number; mode: Mode; t: number;
  tx: number; ty: number; cruise: number; retarget: number; hole: number; side: number;
  el: HTMLDivElement | null; rear: SVGGElement | null; tail: SVGGElement | null; lit: number;
}
interface Hole { x: number; base: number; y: number; mode: "jig" | "busy" | "lower"; line: HTMLSpanElement | null }

export function IceFishingWater() {
  const reducedMotion = useReducedMotion();
  const zone = useRef<HTMLDivElement>(null);
  const school = useRef(new Map<number, Fish>());
  const holes = useRef<Hole[]>(HOLES.map((h) => ({ x: zoneX(h.x), base: h.lure, y: h.lure, mode: "jig", line: null })));
  const [ids, setIds] = useState<number[]>([]);

  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0, last = performance.now(), time = 0, nextId = 0;
    let spawnIn = 0.2, catchIn = expo(CATCH_MEAN_MS / 1000);
    const fishes = school.current, hs = holes.current;

    const spawn = (W: number) => {
      const len = 32 + Math.random() * 12;
      const f: Fish = { id: ++nextId, x: W + len, y: 30 + Math.random() * (WATER_H - 60), vx: -14, vy: 0, len, face: 1, faceS: 1,
        phase: Math.random() * 6, mode: "wander", t: 0, tx: W * (0.4 + Math.random() * 0.5), ty: 30 + Math.random() * (WATER_H - 60),
        cruise: 16, retarget: 5, hole: -1, side: 1, el: null, rear: null, tail: null, lit: -1 };
      fishes.set(f.id, f);
      setIds([...fishes.keys()]);
    };
    const remove = (f: Fish) => { fishes.delete(f.id); setIds([...fishes.keys()]); };

    /** Steer towards a point: fish swim mostly level, slow on arrival, and turn gradually. */
    const steer = (f: Fish, tx: number, ty: number, speed: number, dt: number, agility = 1.1) => {
      const dx = tx - f.x, dy = ty - f.y, d = Math.hypot(dx, dy) || 1;
      const s = speed * Math.min(1, Math.max(0.15, d / 40));
      const k = Math.min(1, agility * dt);
      f.vx += ((dx / d) * s - f.vx) * k;
      f.vy += ((dy / d) * s * 0.55 - f.vy) * k;
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
      const W = zone.current?.clientWidth ?? 480;

      spawnIn -= dt;
      if (fishes.size < POPULATION && spawnIn <= 0) { spawn(W); spawnIn = 2 + expo(3); }

      // Pick a wandering fish for a free lure.
      catchIn -= dt;
      if (catchIn <= 0) {
        const free = hs.map((h, i) => (h.mode === "jig" ? i : -1)).filter((i) => i >= 0);
        const candidates = [...fishes.values()].filter((f) => f.mode === "wander" && f.x < W - 10);
        if (free.length && candidates.length) {
          const hi = free[Math.floor(Math.random() * free.length)], h = hs[hi];
          const f = candidates.sort((a, b) => Math.hypot(a.x - h.x, a.y - h.y) - Math.hypot(b.x - h.x, b.y - h.y))[0];
          f.mode = "approach"; f.hole = hi; f.t = 0; f.side = f.x > h.x ? 1 : -1; h.mode = "busy";
          catchIn = expo(CATCH_MEAN_MS / 1000);
        } else catchIn = 0.8;
      }

      for (const h of hs) {
        if (h.mode === "jig") h.y = h.base + Math.sin(time * 2.2 + h.x) * 4;
        else if (h.mode === "lower") { h.y += 45 * dt; if (h.y >= h.base) { h.y = h.base; h.mode = "jig"; } }
      }

      for (const f of fishes.values()) {
        f.t += dt;
        const h = f.hole >= 0 ? hs[f.hole] : null;
        let pitch = 0, beat = 0, amp = 0;
        if (f.mode === "wander") {
          f.retarget -= dt;
          if (f.retarget <= 0 || Math.hypot(f.tx - f.x, f.ty - f.y) < 10) {
            f.tx = 30 + Math.random() * Math.max(10, W - 50);
            f.ty = 26 + Math.random() * (WATER_H - 52);
            f.cruise = Math.random() < 0.25 ? 5 : 12 + Math.random() * 12;  // sometimes just hang there
            f.retarget = 4 + Math.random() * 7;
          }
          steer(f, f.tx, f.ty, f.cruise, dt);
          f.vy += Math.sin(time * 0.9 + f.id) * 2.5 * dt;
          if (Math.abs(f.vx) > 2) f.face = f.vx < 0 ? 1 : -1;
        } else if (f.mode === "approach" && h) {
          const tx = h.x + f.side * f.len * 0.46;
          steer(f, tx, h.y, 26, dt, 1.6);
          f.face = f.side;
          if (Math.hypot(tx - f.x, h.y - f.y) < 2.5 || f.t > 12) { f.mode = "bite"; f.t = 0; }
        } else if (f.mode === "bite" && h) {
          // Takes the lure and tugs it: the line jerks down a few times.
          h.y = h.base + (f.t < 1 ? Math.max(0, Math.sin(f.t * 30)) * 4 : 0);
          f.x = lerp(f.x, h.x + f.side * f.len * 0.46, 0.3); f.y = lerp(f.y, h.y, 0.3); f.vx = f.vy = 0;
          if (f.t > 1.1) { f.mode = "reel"; f.t = 0; }
        } else if (f.mode === "reel" && h) {
          h.y -= 55 * dt;
          const k = ease(Math.min(1, f.t / 0.45));
          f.x = h.x + f.side * f.len * 0.46 * (1 - k);
          f.y = h.y + f.len * 0.46 * k;
          pitch = 90 * f.face * k;
          if (h.y < -f.len) {
            remove(f); h.mode = "lower"; h.y = -6;
            catchBus.dispatchEvent(new CustomEvent("catch", { detail: f.hole }));
            continue;
          }
        }
        if (f.mode === "wander" || f.mode === "approach") {
          f.x += f.vx * dt; f.y += f.vy * dt;
          if (f.x < 24) { f.x = 24; f.vx = Math.abs(f.vx); f.tx = Math.max(f.tx, 80); }
          f.y = Math.min(WATER_H - 12, Math.max(18, f.y));
          pitch = Math.max(-18, Math.min(18, -f.face * Math.atan2(f.vy, Math.abs(f.vx) + 4) * 57.3));
        }

        // The swim: tail beat speeds up with speed; the body bends in a wave from head to tail.
        const speed = Math.hypot(f.vx, f.vy);
        const struggling = f.mode === "bite" || f.mode === "reel";
        beat = struggling ? 7 : 1.1 + speed * 0.09;
        amp = struggling ? 30 : 7 + Math.min(16, speed * 0.6);
        f.phase += dt * beat * Math.PI * 2;
        f.faceS += (f.face - f.faceS) * Math.min(1, 5 * dt);
        const yaw = Math.sin(f.phase - 2.2) * amp * (struggling ? 0.4 : 0.12);
        const s = f.len / 48;
        if (f.el) {
          f.el.style.transform = `translate(${f.x - 24}px, ${f.y - 10}px) rotate(${pitch + yaw}deg) scale(${f.faceS * s}, ${s})`;
          const lit = Math.round((1.05 - (f.y / WATER_H) * 0.55) * 50) / 50;
          if (lit !== f.lit) { f.lit = lit; f.el.style.filter = `brightness(${lit})`; }
        }
        f.rear?.setAttribute("transform", `rotate(${Math.sin(f.phase - 1.1) * amp * 0.38} 23 10)`);
        f.tail?.setAttribute("transform", `rotate(${Math.sin(f.phase) * amp} 35.5 10)`);
      }

      for (const h of hs) if (h.line) h.line.style.height = `${Math.max(0, h.y)}px`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reducedMotion]);

  const bind = (id: number) => (el: HTMLDivElement | null) => {
    const f = school.current.get(id);
    if (!f) return;
    f.el = el; f.rear = el?.querySelector("[data-rear]") ?? null; f.tail = el?.querySelector("[data-tail]") ?? null;
  };

  return <div className={`full-bleed ${styles.water}`} style={RIG} aria-hidden="true">
    <div className={styles.rays} />
    <div className={styles.underside} />
    <div ref={zone} className={styles.zone}>
      {HOLES.map((h, i) => (
        <span key={h.x} ref={(el) => { holes.current[i].line = el; }} className={styles.line} style={{ left: zoneX(h.x), height: h.lure }}>
          <span className={styles.lure} />
        </span>
      ))}
      {ids.map((id) => (
        <div key={id} ref={bind(id)} className={styles.fish} style={{ transform: "translate(-200px, 0)" }}>
          {/* Drawn facing left in three pieces — head, rear body, tail — so the body can bend as it swims. */}
          <svg viewBox="0 0 48 20" fill="currentColor">
            <g data-rear="">
              <path d="M21 4.2C27 4.8 32 7.6 36 9.2V10.8C32 12.4 27 15.2 21 15.8Z" />
              <path d="M25 5v10M29.5 6.6v6.8" stroke="#55603a" strokeWidth="1.5" />
              <path d="M24 5 27 2.4 32 5.4 30 7Z" fill="#8f7d3d" />
              <g data-tail=""><path d="M35 10 46.5 3.5 43.5 10 46.5 16.5Z" /></g>
            </g>
            <path d="M3 10C8 4 15 3.6 22 4.2V15.8C15 16.4 8 16 3 10Z" />
            <path d="M14 4.5v11M19 4.2v11.6" stroke="#55603a" strokeWidth="1.5" />
            <path d="M12 4.6 15 0.6 22 1.2 23 4.6Z" fill="#8f7d3d" />
            <path d="M14 14 17 18.5 19 15Z" fill="#c5683a" />
            <circle cx="7.5" cy="9" r="1.3" fill="#1c1c1c" />
          </svg>
        </div>
      ))}
    </div>
  </div>;
}
