"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import styles from "./ice-fishing.module.css";

/**
 * Ice-fishing hero for the staff home page. <IceFishingSky> paints the header:
 * a frozen lake at dusk, a shack with a smoking chimney, an auger and drill on
 * the ice, three anglers. <IceFishingWater> sits directly under the header: the
 * same two lines carry on down through the ice, a sonar pings, and now and then
 * a perch swims through and sends an echo back.
 */

// Average gap between fish. ponytail: 3 s for preview; the agreed target is one fish per 5 minutes (300_000).
const FISH_MEAN_MS = 3_000;
const PING_MS = 1_200;
const WATER_H = 170;
/** Scene SVG is 480 wide; holes at x 285 and 396, so the lines below sit this far from its right edge. */
const HOLE_1 = 480 - 285;
const HOLE_2 = 480 - 396;
const RIG: CSSProperties = { ["--rig-right" as string]: "max(24px, 4%)" };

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

export function IceFishingSky() {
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
      <ellipse cx={285} cy={84} rx={12} ry={3.6} fill="#f1f6fa" />
      <ellipse cx={285} cy={84} rx={8.5} ry={2.5} fill="#0d2232" />
      <ellipse cx={396} cy={84} rx={12} ry={3.6} fill="#f1f6fa" />
      <ellipse cx={396} cy={84} rx={8.5} ry={2.5} fill="#0d2232" />
      {/* Auger with its drill, lying on the ice */}
      <polyline points="330,79 334,86 338,79 342,86 346,79 350,86 354,79 358,86 362,79 366,86 370,79" fill="none" stroke="#b9c3cb" strokeWidth={1.3} />
      <line x1={322} y1={82.5} x2={372} y2={82.5} stroke="#8d989f" strokeWidth={2} />
      <polygon points="371,78.5 377,82.5 371,86.5" fill="#6f7a82" />
      <rect x={302} y={79} width={18} height={7} rx={2} fill="#2b3640" />
      <rect x={319} y={80.5} width={4} height={4} fill="#8a949c" />
      <rect x={307} y={85} width={5.5} height={6} fill="#2b3640" />
      <rect x={305} y={90} width={10} height={3} rx={1} fill="#e8b524" />
      {/* Anglers, rods, lines */}
      <Angler x={200} color="#d9a531" hand={[207, 60]} />
      <line x1={205} y1={63} x2={214} y2={30} stroke="#16191c" strokeWidth={1.4} />
      <Angler x={248} color="#d2552c" seated hand={[259, 62]} />
      <line x1={257} y1={64} x2={285} y2={54} stroke="#16191c" strokeWidth={1.4} />
      <line x1={285} y1={54} x2={285} y2={84} stroke="#eef4f9" strokeWidth={0.6} />
      <Angler x={432} color="#b8382f" hand={[423, 60]} />
      <line x1={425} y1={62} x2={396} y2={46} stroke="#16191c" strokeWidth={1.4} />
      <line x1={396} y1={46} x2={396} y2={84} stroke="#eef4f9" strokeWidth={0.6} />
    </svg>
  </div>;
}

type Fish = { id: number; born: number; dur: number; dir: 1 | -1; y: number; size: number };
type Echo = { id: number; x: number; y: number; size: number };
const FROM = -8, TO = 108; // cqw
const xAt = (f: Fish, now: number) => { const p = Math.min(1, (now - f.born) / f.dur); return f.dir === 1 ? FROM + (TO - FROM) * p : TO - (TO - FROM) * p; };

export function IceFishingWater() {
  const reducedMotion = useReducedMotion();
  const [fish, setFish] = useState<Fish[]>([]);
  const [echoes, setEchoes] = useState<Echo[]>([]);
  const [lastDepth, setLastDepth] = useState<number | null>(null);
  const fishRef = useRef<Fish[]>([]);
  fishRef.current = fish;

  // Spawn: exponential gaps around FISH_MEAN_MS, so arrivals feel like chance, not a metronome.
  useEffect(() => {
    if (reducedMotion) return;
    let id = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      timer = setTimeout(() => {
        const now = Date.now();
        const f: Fish = { id: ++id, born: now, dur: 16_000 + Math.random() * 10_000, dir: Math.random() < 0.5 ? 1 : -1, y: 40 + Math.random() * (WATER_H - 60), size: 30 + Math.random() * 18 };
        setFish((list) => [...list.filter((o) => now - o.born < o.dur), f]);
        next();
      }, -Math.log(1 - Math.random()) * FISH_MEAN_MS);
    };
    next();
    return () => clearTimeout(timer);
  }, [reducedMotion]);

  // Each ping that finds a fish sends an echo back from where the fish is right now.
  useEffect(() => {
    if (reducedMotion) return;
    let id = 0;
    const t = setInterval(() => {
      const now = Date.now();
      const live = fishRef.current.filter((f) => now - f.born < f.dur);
      if (!live.length) { setLastDepth(null); return; }
      const found = live.map((f) => ({ id: ++id, x: xAt(f, now + 500), y: f.y, size: f.size }));
      setTimeout(() => {
        setEchoes((e) => [...e.slice(-12), ...found]);
        setLastDepth(Math.min(...found.map((e) => e.y)));
      }, 500);
    }, PING_MS);
    return () => clearInterval(t);
  }, [reducedMotion]);

  const metres = (y: number) => (0.6 + (y / WATER_H) * 5.4).toFixed(1);
  return <div className={`full-bleed ${styles.water}`} style={RIG} aria-hidden="true">
    <div className={styles.rays} />
    <div className={styles.underside} />
    {fish.map((f) => (
      <span key={f.id} className={styles.fish} data-dir={f.dir}
        style={{ top: f.y, width: f.size, animationDuration: `${f.dur}ms`, filter: `brightness(${1.05 - f.y / WATER_H * 0.6})`,
          ["--from" as string]: `${f.dir === 1 ? FROM : TO}cqw`, ["--to" as string]: `${f.dir === 1 ? TO : FROM}cqw` }}
        onAnimationEnd={() => setFish((list) => list.filter((o) => o.id !== f.id))}>
        <svg viewBox="0 0 48 20" fill="currentColor">
          <path d="M3 10C9 3 25 2.5 35 9.5 25 17 9 17 3 10Z" />
          <path d="M34 10 46 3.5 43 10 46 16.5Z" />
          <path d="M14 4.5 18 0.5 26 1 28 5Z" fill="#8f7d3d" />
          <path d="M14 5v10M19 4v12M24 4.5v11M29 6v8" stroke="#55603a" strokeWidth="1.6" />
          <circle cx="8" cy="9" r="1.3" fill="#1c1c1c" />
        </svg>
      </span>
    ))}
    {echoes.map((e) => <span key={e.id} className={styles.echo} style={{ left: `calc(${e.x}cqw + ${e.size / 2}px)`, top: e.y + e.size * 0.2 }}
      onAnimationEnd={() => setEchoes((list) => list.filter((o) => o.id !== e.id))} />)}
    <div style={{ position: "absolute", top: 0, bottom: 0, right: `calc(var(--rig-right) + ${HOLE_1}px)`, width: 0 }}>
      <span className={styles.ping} style={{ left: -5 }} />
      <span className={`${styles.ping} ${styles.pingLate}`} style={{ left: -5 }} />
      <span className={styles.line} style={{ left: -5, height: 14, opacity: 0.6 }} />
      <span className={styles.transducer} style={{ left: -5 }} />
      <span className={`${styles.line} ${styles.jig}`} style={{ height: 66 }}><span className={styles.lure} /></span>
    </div>
    <div style={{ position: "absolute", top: 0, bottom: 0, right: `calc(var(--rig-right) + ${HOLE_2}px)`, width: 0 }}>
      <span className={`${styles.line} ${styles.jig}`} style={{ height: 106, animationDelay: "-1.3s" }}><span className={styles.lure} /></span>
    </div>
    <span className={styles.sonar}>Sonar · {lastDepth === null ? "no fish" : <>fish at <b>{metres(lastDepth)} m</b></>}</span>
  </div>;
}
