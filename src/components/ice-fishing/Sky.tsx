"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { WinterSnowfall } from "@/components/design-system/WinterSnowfall";
import { BUCKET_SIZE, DECOR_IDS, TRAILER_CARRY, capacity, isPlant, lureName, money, type DecorId, type SpeciesId } from "@/lib/ice-fishing/game";
import { MiniCatch } from "./art";
import { ANGLER_COLORS, BUCKETS, HOLES, RIG, TIP_Y } from "./layout";
import {
  bus, closeLake, ensureLoaded, gameNow, jail, openLake, readGame, recordCatch, setPlantsOnly, ship, togglePanel, togglePause, useGame, useNow,
} from "./store";
import styles from "./ice-fishing.module.css";

/**
 * The header half of the ice-fishing game: a frozen lake at dusk with the
 * player's shack, snowmobile and trailer, buckets, holes and anglers drawn
 * from their saved levels, whatever they have built on the ice, and the BHN
 * credit panel in the top-right corner. Catches arrive from the water band on
 * the bus and are tossed into the buckets here; a hooked diver brings the police.
 */
const SLED_COLORS = ["#f1b51c", "#e2462f", "#2f7fd6", "#2b3036"];
/** How long the snowmobile takes to drive off (and back), by level: the starter one is slow. */
const DRIVE_MS = [9000, 6500, 4500, 3000];
const LAND_MS = 2200;
const JAIL_MS = 45_000;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);
type SledPhase = "parked" | "loading" | "leaving" | "away" | "returning";
type Bust = { hole: number; phase: "swear" | "arrive" | "cuff" | "leave" };

function Angler({ x, color }: { x: number; color: string }) {
  return <g>
    <rect x={x - 7} y={70} width={14} height={12} rx={1.5} fill="#dfe5ea" stroke="#9aa7b2" strokeWidth={0.6} />
    <rect x={x} y={66} width={11} height={4.5} rx={2} fill="#1d2630" />
    <rect x={x + 8} y={68} width={4} height={14} fill="#1d2630" />
    <path d={`M${x - 8} 71Q${x - 9} 55 ${x} 51Q${x + 9} 55 ${x + 8} 71Z`} fill={color} />
    <line x1={x + 4} y1={58} x2={x + 11} y2={62} stroke={color} strokeWidth={3.2} strokeLinecap="round" />
    <circle cx={x} cy={46} r={6} fill={color} />
    <circle cx={x + 1} cy={46} r={4.2} fill="#ece4d5" />
    <circle cx={x + 1.5} cy={46} r={2.7} fill="#c39276" />
  </g>;
}

/** The auger and its drill lie where the next hole will go. */
function Auger({ cx }: { cx: number }) {
  const x0 = cx - 36;
  const flights = Array.from({ length: 11 }, (_, k) => `${x0 + 28 + k * 4},${k % 2 ? 86 : 79}`).join(" ");
  return <g>
    <polyline points={flights} fill="none" stroke="#b9c3cb" strokeWidth={1.3} />
    <line x1={x0 + 20} y1={82.5} x2={x0 + 70} y2={82.5} stroke="#8d989f" strokeWidth={2} />
    <polygon points={`${x0 + 69},78.5 ${x0 + 75},82.5 ${x0 + 69},86.5`} fill="#6f7a82" />
    <rect x={x0} y={79} width={18} height={7} rx={2} fill="#2b3640" />
    <rect x={x0 + 17} y={80.5} width={4} height={4} fill="#8a949c" />
    <rect x={x0 + 5} y={85} width={5.5} height={6} fill="#2b3640" />
    <rect x={x0 + 3} y={90} width={10} height={3} rx={1} fill="#e8b524" />
  </g>;
}

const Smoke = ({ x, y }: { x: number; y: number }) => <>{[0, 2, 4].map((d) => <circle key={d} className={styles.smoke} cx={x} cy={y} r={4} style={{ animationDelay: `${d}s` }} />)}</>;
const Window = ({ x, y, w = 12, h = 10 }: { x: number; y: number; w?: number; h?: number }) => <>
  <rect x={x} y={y} width={w} height={h} fill="#f6b44c" />
  <rect x={x} y={y} width={w} height={h} fill="none" stroke="#3a1a12" strokeWidth={1.1} />
</>;

/** Shanty → insulated shack → heated cabin → lakeside lodge. */
function Shack({ level }: { level: number }) {
  if (level >= 4) {
    const lights = Array.from({ length: 13 }, (_, i) => { const t = i / 12, x = lerp(28, 114, t), y = t < 0.5 ? lerp(37, 10, t * 2) : lerp(10, 37, (t - 0.5) * 2); return { x, y, c: ["#ffd27a", "#ff8f6b", "#9fe3ff", "#a8f0a0"][i % 4] }; });
    return <g>
      <line x1={22} y1={38} x2={22} y2={82} stroke="#9aa5ae" strokeWidth={1.2} /><path d="M22 39 33 42.5 22 46Z" fill="#d2552c" />
      <rect x={92} y={6} width={9} height={26} fill="#6b6f74" /><Smoke x={96.5} y={2} />
      <rect x={32} y={34} width={78} height={48} fill="#4e3424" />
      <path d="M32 58H110" stroke="rgba(0,0,0,.25)" strokeWidth={1.4} />
      <polygon points="26,36 71,8 116,36" fill="#1f2a33" />
      <polyline points="26,35 71,7 116,35" fill="none" stroke="#eef4f9" strokeWidth={2.6} strokeLinejoin="round" />
      {lights.map((l, i) => <circle key={i} cx={l.x} cy={l.y + 2.5} r={1.2} fill={l.c} />)}
      <Window x={42} y={40} w={10} h={9} /><Window x={58} y={40} w={10} h={9} /><Window x={86} y={40} w={10} h={9} />
      <Window x={38} y={63} /><Window x={54} y={63} />
      <rect x={76} y={63} width={20} height={19} fill="#2f1d12" /><path d="M86 63V82" stroke="#1b100a" strokeWidth={1} />
      <rect x={73} y={55.5} width={26} height={6} rx={1} fill="#e9dcc0" />
      <text x={86} y={60} fontSize={4.4} fontWeight={700} textAnchor="middle" fill="#3a2a1a">BHN LODGE</text>
    </g>;
  }
  if (level === 3) return <g>
    <rect x={96} y={12} width={5} height={24} fill="#5d6670" /><rect x={94.5} y={10} width={8} height={3} fill="#3d444b" /><Smoke x={98.5} y={7} />
    <rect x={36} y={42} width={72} height={40} fill="#5e3a24" />
    <path d="M36 50H108M36 58H108M36 66H108M36 74H108" stroke="rgba(0,0,0,.22)" strokeWidth={1.2} />
    <polygon points="30,44 72,20 114,44" fill="#24302b" />
    <polyline points="30,43 72,19 114,43" fill="none" stroke="#eef4f9" strokeWidth={2.6} strokeLinejoin="round" />
    <Window x={42} y={52} /><Window x={58} y={52} />
    <rect x={80} y={56} width={16} height={26} fill="#3d2416" /><circle cx={93} cy={70} r={1} fill="#e8c27a" />
    <circle cx={102} cy={54} r={6} fill="rgba(255,200,90,.25)" /><circle cx={102} cy={54} r={1.6} fill="#ffd27a" />
  </g>;
  if (level === 2) return <g>
    <rect x={88} y={20} width={7} height={22} fill="#3a2a26" /><Smoke x={91.5} y={16} />
    <rect x={44} y={46} width={60} height={36} fill="#6d2f22" />
    <path d="M44 52H104M44 58H104M44 64H104M44 70H104M44 76H104" stroke="rgba(0,0,0,.18)" strokeWidth={0.8} />
    <polygon points="38,48 74,28 110,48" fill="#2a1b18" />
    <polyline points="38,47 74,27 110,47" fill="none" stroke="#eef4f9" strokeWidth={2.4} strokeLinejoin="round" />
    <Window x={49} y={55} w={10} h={9} /><Window x={64} y={55} w={10} h={9} />
    <rect x={82} y={58} width={14} height={24} fill="#5a2418" /><circle cx={93} cy={70} r={1} fill="#e8c27a" />
  </g>;
  return <g>
    <rect x={88} y={24} width={7} height={18} fill="#3a2a26" /><Smoke x={91.5} y={20} />
    <rect x={44} y={46} width={60} height={36} fill="#7a3324" />
    <polygon points="38,48 74,28 110,48" fill="#2a1b18" />
    <polyline points="38,47 74,27 110,47" fill="none" stroke="#eef4f9" strokeWidth={2.4} strokeLinejoin="round" />
    <Window x={52} y={56} w={13} h={10} />
    <rect x={78} y={58} width={15} height={24} fill="#5a2418" /><circle cx={90} cy={70} r={1} fill="#e8c27a" />
  </g>;
}

const MiniBucket = ({ x, y, w = 11 }: { x: number; y: number; w?: number }) => <g>
  <rect x={x} y={y + 1} width={w} height={9} rx={1.2} fill="#3f6f99" />
  <rect x={x - 0.6} y={y} width={w + 1.2} height={2} rx={0.9} fill="#5d8db8" />
</g>;

function Sled({ level, trailer, loaded, phase, distance }: { level: number; trailer: number; loaded: number; phase: SledPhase; distance: number }) {
  const drive = DRIVE_MS[level - 1];
  const style: CSSProperties =
    phase === "leaving" ? { transform: `translateX(${-distance}px)`, transition: `transform ${drive}ms cubic-bezier(.45,0,.85,.5)` }
    : phase === "away" ? { transform: `translateX(${-distance}px) scaleX(-1)` }
    : phase === "returning" ? { transform: "translateX(0) scaleX(-1)", transition: `transform ${drive}ms cubic-bezier(.15,.55,.5,1)` }
    : {};
  const show = phase === "loading" || phase === "leaving" || phase === "away" ? loaded : 0;
  const slots = trailer === 0 ? [[168, 61]] : trailer === 1 ? [[193, 70], [205, 70]] : [[191, 70], [201, 70], [211, 70], [221, 70]];
  return <g className={styles.sled} style={style}>
    {trailer > 0 && <g>
      <path d={`M176 82H${trailer === 1 ? 190 : 188}`} stroke="#3a4148" strokeWidth={1.4} />
      <rect x={trailer === 1 ? 190 : 188} y={79} width={trailer === 1 ? 28 : 46} height={4} rx={1} fill="#6b5235" />
      <path d={`M${trailer === 1 ? 188 : 186} 89H${trailer === 1 ? 220 : 236}`} stroke="#22262b" strokeWidth={1.6} strokeLinecap="round" />
      <path d={`M${trailer === 1 ? 194 : 192} 83v6M${trailer === 1 ? 214 : 230} 83v6`} stroke="#22262b" strokeWidth={1.2} />
    </g>}
    <g transform="translate(10 0)">
      <path d="M108 89H132M108 89q-4 0-4-4M122 89l3-7" fill="none" stroke="#22262b" strokeWidth={2} strokeLinecap="round" />
      <rect x={134} y={82} width={30} height={7} rx={3.5} fill="#22262b" />
      {[138, 149, 160].map((x) => <circle key={x} cx={x} cy={85.5} r={2} fill="#5b636b" />)}
      <path d="M112 83C114 76 120 73 128 73L144 72L150 76H164L166 83Z" fill={SLED_COLORS[level - 1]} />
      {level >= 3 && <path d="M118 79H162" stroke="rgba(255,255,255,.55)" strokeWidth={1.2} />}
      <path d="M124 73 129 65.5 134 66.5 131 73Z" fill="rgba(200,230,255,.75)" />
      <rect x={140} y={69.5} width={20} height={4} rx={2} fill="#1d2630" />
      <rect x={158} y={71} width={10} height={2} fill="#3a4148" />
      <circle cx={114.5} cy={80} r={1.4} fill="#fff4c2" />
      <path d="M142 71 136 76" stroke="#1d2630" strokeWidth={3} strokeLinecap="round" />
      <path d="M140 72Q139 61 147 58Q155 61 154 72Z" fill="#2e5f86" />
      <line x1={143} y1={63} x2={133.5} y2={68.5} stroke="#2e5f86" strokeWidth={3} strokeLinecap="round" />
      <line x1={131} y1={70} x2={136} y2={67.5} stroke="#1d2630" strokeWidth={1.6} strokeLinecap="round" />
      <circle cx={146} cy={53} r={5.5} fill="#2e5f86" /><circle cx={145} cy={53} r={3.9} fill="#ece4d5" /><circle cx={144.5} cy={53} r={2.5} fill="#c39276" />
    </g>
    {slots.slice(0, show).map(([x, y], i) => <g key={i} className={phase === "loading" ? styles.hop : undefined}><MiniBucket x={x} y={y} w={trailer === 0 ? 11 : 9} /></g>)}
  </g>;
}

/** Buckets on the ice, filled in order; the cluster is the button that ships them. */
function Buckets({ items, owned, hidden }: { items: SpeciesId[]; owned: number; hidden: boolean }) {
  const cap = owned * BUCKET_SIZE, count = items.length, full = count >= cap, w = full ? 42 : 30;
  if (hidden) return null;
  const order = BUCKETS.slice(0, owned).map((b, i) => ({ ...b, i })).sort((a, b) => a.y - b.y);
  return <g className={styles.bucket} role="button" tabIndex={0}
    aria-label={`${full ? "Buckets full" : `Buckets ${count} of ${cap}`}: ship them on the snowmobile`}
    onClick={() => void ship()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void ship(); } }}>
    <rect x={250 - w / 2} y={owned > 2 ? 49 : 56} width={w} height={11} rx={3} fill={full ? "#d99a1e" : "rgba(8,22,34,.85)"} />
    <text x={250} y={owned > 2 ? 56.6 : 63.6} textAnchor="middle" fontSize={7} fontWeight={700} fill={full ? "#2a1a00" : "#e4f1f8"}>{full ? "Full · ship" : `${count}/${cap}`}</text>
    {order.map(({ x, y, i }) => {
      const inside = items.slice(i * BUCKET_SIZE, (i + 1) * BUCKET_SIZE), top = 70 + y;
      return <g key={i} className={styles.fresh}>
        {/* The last two things in: a tail for a fish, a frond for a sea vegetable. */}
        {inside.slice(-2).map((sp, k) => { const cx = x - 2 + k * 4; return isPlant(sp)
          ? <path key={k} d={`M${cx} ${top + 0.5}C${cx - 1.6} ${top - 2} ${cx + 1.4} ${top - 4} ${cx - 0.4} ${top - 7.5}C${cx + 1.8} ${top - 5} ${cx + 0.6} ${top - 2} ${cx + 1} ${top + 0.5}Z`} fill="#5d9a45" />
          : <polygon key={k} fill="#b39d55" points={`${cx - 0.8},${top} ${cx + 0.8},${top} ${cx + 0.6},${top - 3.4} ${cx + 2.8},${top - 6} ${cx},${top - 4.6} ${cx - 2.8},${top - 6} ${cx - 0.6},${top - 3.4}`} />; })}
        <rect className={styles.bucketBody} x={x - 7} y={top} width={14} height={12} rx={1.5} fill="#3f6f99" />
        <rect x={x - 7.8} y={top - 1} width={15.6} height={2.2} rx={1} fill={inside.length >= BUCKET_SIZE ? "#d99a1e" : "#5d8db8"} />
      </g>;
    })}
  </g>;
}

/** The police: a patrol snowmobile with its lights going. */
function Police({ phase, x, distance, prisoner }: { phase: Bust["phase"]; x: number; distance: number; prisoner: string | null }) {
  const style: CSSProperties =
    phase === "swear" ? { transform: `translateX(${-distance}px)` }
    : phase === "arrive" ? { transform: `translateX(${x}px)`, transition: "transform 3.4s cubic-bezier(.15,.6,.4,1)" }
    : phase === "cuff" ? { transform: `translateX(${x}px)` }
    : { transform: `translateX(${-distance}px)`, transition: "transform 3.4s cubic-bezier(.5,0,.85,.45)" };
  return <g style={style}>
    <path d="M0 89H26M0 89q-4 0-4-4M14 89l3-7" fill="none" stroke="#22262b" strokeWidth={2} strokeLinecap="round" />
    <rect x={26} y={82} width={30} height={7} rx={3.5} fill="#22262b" />
    <path d="M4 83C6 76 12 73 20 73L36 72L42 76H56L58 83Z" fill="#f4f6f8" />
    <path d="M8 79H56" stroke="#1f4fa8" strokeWidth={2} />
    <text x={34} y={81.6} fontSize={3.6} fontWeight={800} textAnchor="middle" fill="#1f4fa8">POLICE</text>
    <rect className={styles.siren} x={30} y={66} width={8} height={3} rx={1} />
    <path d="M38 72Q37 61 45 58Q53 61 52 72Z" fill="#1d2b4a" />
    <circle cx={44} cy={53} r={5} fill="#c39276" />
    <path d="M38.6 50.6H49.4V49C49.4 47 47 46 44 46S38.6 47 38.6 49Z" fill="#1d2b4a" />
    <rect x={38} y={50.4} width={12} height={1.6} fill="#0f1830" />
    {prisoner && <g>
      <path d="M52 73Q52 63 58 61Q64 63 64 73Z" fill={prisoner} />
      <circle cx={58} cy={56.5} r={4.6} fill={prisoner} /><circle cx={58.6} cy={56.5} r={3.2} fill="#ece4d5" /><circle cx={59} cy={56.5} r={2} fill="#c39276" />
      <circle cx={56} cy={68} r={1.4} fill="none" stroke="#c9d2da" strokeWidth={0.8} /><circle cx={59} cy={68} r={1.4} fill="none" stroke="#c9d2da" strokeWidth={0.8} />
    </g>}
  </g>;
}

// ── Things built on the ice ───────────────────────────────────────
const SNOW = "#f4f8fb", SHADE = "rgba(150,182,210,.4)", ICE = "rgba(176,222,255,.78)", ICE_EDGE = "#e3f5ff";
function Snowman({ x = 0, s = 1, hat = "none", scarf = false }: { x?: number; s?: number; hat?: "none" | "top" | "beanie"; scarf?: boolean }) {
  return <g transform={`translate(${x} ${36 - 36 * s}) scale(${s})`}>
    <ellipse cx={11} cy={30} rx={8} ry={6} fill={SNOW} /><ellipse cx={13} cy={32} rx={6} ry={3.2} fill={SHADE} />
    <ellipse cx={11} cy={20} rx={6} ry={5} fill={SNOW} />
    <circle cx={11} cy={11.5} r={4.4} fill={SNOW} />
    <circle cx={9.6} cy={10.8} r={0.6} fill="#222" /><circle cx={12.4} cy={10.8} r={0.6} fill="#222" />
    <path d="M11 12 15 12.8 11 13Z" fill="#f08a2c" />
    <path d="M5.5 18.5 1 15M16.5 18.5 21 15.6" stroke="#5a4030" strokeWidth={0.9} />
    <circle cx={11} cy={18.6} r={0.6} fill="#222" /><circle cx={11} cy={21.6} r={0.6} fill="#222" />
    {scarf && <><path d="M6.8 15.4H15.2V17H6.8Z" fill="#c8352b" /><path d="M13.4 16.6 14.4 21.4 12.4 21.4Z" fill="#c8352b" /></>}
    {hat === "top" && <><rect x={7.6} y={2.4} width={6.8} height={5} fill="#1d2228" /><rect x={6} y={6.8} width={10} height={1.4} fill="#1d2228" /><rect x={7.6} y={5.6} width={6.8} height={1} fill="#c8352b" /></>}
    {hat === "beanie" && <><path d="M7 9C7 5.6 15 5.6 15 9Z" fill="#3b7dd8" /><circle cx={11} cy={5.4} r={1.2} fill="#f4f8fb" /></>}
  </g>;
}
const Flame = ({ x, y }: { x: number; y: number }) => <g>
  <path d={`M${x - 4} ${y}h8M${x - 3} ${y - 1}l6-2M${x + 3} ${y - 1}l-6-2`} stroke="#5a4030" strokeWidth={1.2} />
  <path className={styles.flame} d={`M${x} ${y - 9}C${x + 3} ${y - 5} ${x + 3.4} ${y - 2} ${x} ${y - 1.4}C${x - 3.4} ${y - 2} ${x - 3} ${y - 5} ${x} ${y - 9}Z`} fill="#ffb347" />
</g>;
function Igloo({ x = 0, s = 1 }: { x?: number; s?: number }) {
  return <g transform={`translate(${x} ${18 - 18 * s}) scale(${s})`}>
    <path d="M2 18C2 7 9 2 16 2S30 7 30 18Z" fill="#eef5fa" />
    <path d="M4 13H28M7 8H25M10 18V13M16 18V13M22 18V13M13 13V8M19 13V8" stroke="rgba(150,180,205,.6)" strokeWidth={0.6} />
    <path d="M11 18V14C11 11.4 13 10 15 10S19 11.4 19 14V18Z" fill="#9fb8cc" />
    <path d="M12.5 18V14.4C12.5 12.6 13.6 11.6 15 11.6S17.5 12.6 17.5 14.4V18Z" fill="#3b5266" />
  </g>;
}
function Skater({ color, delay }: { color: string; delay: number }) {
  return <g className={styles.skater} style={{ animationDelay: `${delay}s` }}>
    <path d="M0 22l-2 4M0 22l2 4" stroke="#1d2630" strokeWidth={1.2} />
    <path d="M-3 22Q-3.4 15 0 13.6Q3.4 15 3 22Z" fill={color} />
    <circle cx={0} cy={11} r={2.4} fill="#c39276" /><path d="M-2.6 10.4C-2.6 7.6 2.6 7.6 2.6 10.4Z" fill={color} />
    <path d="M2.6 18l5 4" stroke="#7a5230" strokeWidth={0.9} />
  </g>;
}
function Decor({ item, level }: { item: DecorId; level: number }) {
  switch (item) {
    case "snowman": return level >= 3
      ? <svg viewBox="0 0 58 36" width={58} height={36}><Snowman hat="top" scarf /><Snowman x={20} s={0.8} hat="beanie" scarf /><Snowman x={38} s={0.6} hat="beanie" /></svg>
      : <svg viewBox="0 0 22 36" width={22} height={36}><Snowman hat={level >= 2 ? "top" : "none"} scarf={level >= 2} /></svg>;
    case "igloo": return level >= 2
      ? <svg viewBox="0 0 78 20" width={78} height={20}><Igloo /><Flame x={38} y={19} /><Igloo x={46} s={0.75} /></svg>
      : <svg viewBox="0 0 32 18" width={32} height={18}><Igloo /></svg>;
    case "castle": {
      if (level >= 3) return <svg viewBox="0 0 64 46" width={64} height={46}>
        <path d="M6 46V22L10 8L14 22V46ZM50 46V22L54 8L58 22V46ZM24 46V16L32 0L40 16V46Z" fill={ICE} stroke={ICE_EDGE} strokeWidth={0.6} />
        <path d="M10 46V30H54V46Z" fill={ICE} stroke={ICE_EDGE} strokeWidth={0.6} />
        <path d="M28 46V38C28 35.6 30 34 32 34S36 35.6 36 38V46Z" fill="#5f8fb0" />
        <circle className={styles.sparkle} cx={32} cy={6} r={1.4} fill="#fff" /><circle className={styles.sparkle} cx={10} cy={12} r={1} fill="#fff" style={{ animationDelay: ".8s" }} />
        <circle className={styles.sparkle} cx={54} cy={12} r={1} fill="#fff" style={{ animationDelay: "1.6s" }} />
      </svg>;
      if (level === 2) return <svg viewBox="0 0 56 36" width={56} height={36}>
        <path d="M2 36V12H4V9H6V12H8V9H10V12H12V36ZM44 36V12H46V9H48V12H50V9H52V12H54V36Z" fill={SNOW} />
        <path d="M12 36V20H14V17H18V20H22V17H26V20H30V17H34V20H38V17H42V20H44V36Z" fill="#e4edf4" />
        <path d="M24 36V29C24 26.6 26 25 28 25S32 26.6 32 29V36Z" fill="#7d93a6" />
        <path d="M7 9V2M49 9V2" stroke="#7a5230" strokeWidth={0.8} /><path d="M7 2 12 3.6 7 5.2Z" fill="#d2552c" /><path d="M49 2 54 3.6 49 5.2Z" fill="#3b7dd8" />
      </svg>;
      return <svg viewBox="0 0 40 18" width={40} height={18}>
        <path d="M0 18V8H4V5H8V8H12V5H16V8H20V5H24V8H28V5H32V8H36V5H40V18Z" fill={SNOW} />
        <circle cx={34} cy={15.6} r={2} fill="#e4edf4" /><circle cx={37.4} cy={16} r={1.8} fill="#e4edf4" /><circle cx={35.6} cy={13} r={1.8} fill="#e4edf4" />
      </svg>;
    }
    case "rink": return <svg viewBox="0 0 96 28" width={96} height={28} style={{ overflow: "visible" }}>
      <rect x={2} y={18} width={92} height={10} rx={5} fill="#e9f4fb" stroke="#b9d3e4" strokeWidth={0.8} />
      <path d="M48 18V28" stroke="#d44" strokeWidth={0.8} /><path d="M30 18V28M66 18V28" stroke="#3b7dd8" strokeWidth={0.6} />
      <path d="M7 20v6M89 20v6" stroke="#d44" strokeWidth={1.6} />
      {level >= 2 && <><Skater color="#d2552c" delay={0} /><Skater color="#3b7dd8" delay={-3} /></>}
    </svg>;
    case "sculpture": return level >= 2
      ? <svg viewBox="0 0 54 36" width={54} height={36}>
        <rect x={8} y={32} width={38} height={4} fill="#dfe9f1" />
        <path d="M10 32C12 24 20 26 22 20S18 8 26 6 38 10 34 16 28 22 36 24 46 22 48 16C50 22 46 30 38 32Z" fill={ICE} stroke={ICE_EDGE} strokeWidth={0.6} />
        <path d="M24 12 16 2 28 9ZM30 12 40 1 34 11Z" fill={ICE} stroke={ICE_EDGE} strokeWidth={0.5} />
        <circle cx={27} cy={9} r={0.8} fill="#2a5d80" /><circle className={styles.sparkle} cx={40} cy={2} r={1} fill="#fff" />
      </svg>
      : <svg viewBox="0 0 26 28" width={26} height={28}>
        <rect x={3} y={24} width={20} height={4} fill="#dfe9f1" />
        <path d="M4 24C4 18 10 16 16 18S22 14 19 10 14 4 17 2C21 4 22 10 22 14S20 22 16 24Z" fill={ICE} stroke={ICE_EDGE} strokeWidth={0.6} />
        <path d="M17 2 20.6 1.4 18.4 3.6Z" fill="#ffd27a" /><circle className={styles.sparkle} cx={8} cy={20} r={0.9} fill="#fff" />
      </svg>;
  }
}

function Hud() {
  const g = useGame(), now = useNow(), p = g.player;
  const away = p?.tripUntil != null && now > 0 && p.tripUntil > now;
  const jailedFor = now > 0 ? Math.max(0, ...g.jailedUntil.map((t) => t - Date.now())) : 0;
  const count = p?.bucket.length ?? 0, cap = p ? capacity(p) : BUCKET_SIZE;
  const status = g.status === "loading" ? "Loading your record…"
    : g.status === "error" ? g.note ?? "Couldn't load your record."
    : g.note ?? (!g.lakeOpen ? "Click the lake to start fishing"
      : jailedFor > 0 ? `An angler is at the police station — back in ${Math.ceil(jailedFor / 1000)} s`
      : count >= cap ? "Buckets full — click them to ship"
      : away ? `Snowmobile back in ${Math.ceil((p!.tripUntil! - now) / 1000)} s`
      : g.paused ? "Paused" : `Buckets ${count}/${cap} · click a line to fish`);
  const onLine = p ? (p.equipped ? p.tackle[p.equipped] ?? 0 : p.lures) : 0;
  return <div className={styles.hud}>
    <p className={styles.hudStatus} role="status">{status}</p>
    <div className={styles.hudRow}>
      <span className={styles.pill}>BHN credit</span>
      <strong className={styles.balance}>{p ? money(p.balance) : "—"}</strong>
      {g.delta && <span key={g.delta.id} className={`${styles.delta} ${g.delta.cents < 0 ? styles.deltaBad : styles.deltaGood}`}>{g.delta.cents > 0 ? "+" : ""}{money(g.delta.cents)}</span>}
      <button type="button" className={styles.btn} onClick={togglePause}>{g.paused ? "Resume" : "Pause"}</button>
    </div>
    {p && <div className={styles.hudRow}>
      <span className={styles.hudLabel}>Catch</span>
      <div className={styles.seg} role="group" aria-label="What you catch">
        <button type="button" className={`${styles.btn} ${!p.plantsOnly ? styles.on : ""}`} aria-pressed={!p.plantsOnly} onClick={() => void setPlantsOnly(false)}>Everything</button>
        <button type="button" className={`${styles.btn} ${p.plantsOnly ? styles.on : ""}`} aria-pressed={p.plantsOnly} onClick={() => void setPlantsOnly(true)}>Plants only</button>
      </div>
    </div>}
    {p && <div className={styles.hudRow}>
      <span className={styles.hudLabel}>{lureName(p.equipped)} ×{onLine} · Fuel {p.fuel}</span>
      <div className={styles.seg}>
        <button type="button" className={`${styles.btn} ${g.panelOpen ? styles.on : ""}`} aria-pressed={g.panelOpen} onClick={togglePanel}>Shop &amp; market</button>
        <button type="button" className={styles.btn} onClick={g.lakeOpen ? closeLake : openLake}>{g.lakeOpen ? "Fold lake" : "Open lake"}</button>
      </div>
    </div>}
  </div>;
}

export function IceFishingSky() {
  const g = useGame(), p = g.player;
  const holes = p?.holes ?? 1;
  const [landing, setLanding] = useState<SpeciesId[][]>([[], [], [], []]);
  const [sled, setSled] = useState<SledPhase>("parked");
  const [loaded, setLoaded] = useState(0);
  const [bust, setBust] = useState<Bust | null>(null);
  const distance = useRef(1600);
  const lines = useRef<(SVGLineElement | null)[]>([]);
  const catches = useRef<(SVGGElement | null)[]>([]);
  const rods = useRef<(SVGGElement | null)[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(setTimeout(fn, ms)); };

  useEffect(() => { void ensureLoaded(); const t = timers.current; return () => t.forEach(clearTimeout); }, []);

  // The angler at the clicked hole jigs the rod.
  useEffect(() => {
    const onJig = (e: Event) => {
      const i = (e as CustomEvent<number>).detail;
      rods.current[i]?.animate([{ rotate: "0deg" }, { rotate: "-8deg" }, { rotate: "5deg" }, { rotate: "-6deg" }, { rotate: "3deg" }, { rotate: "0deg" }], { duration: 700, easing: "ease-in-out" });
    };
    bus.addEventListener("jig", onJig);
    return () => bus.removeEventListener("jig", onJig);
  }, []);

  // A catch: up out of the hole to the rod tip, unhooked, tossed into the next bucket with room.
  // A hooked diver instead climbs out swearing, and the police come for the angler.
  useEffect(() => {
    const active = new Map<number, { start: number; species: SpeciesId[]; bucket: { x: number; y: number } }>();
    let raf = 0;
    const frame = (now: number) => {
      active.forEach((a, h) => {
        const hole = HOLES[h], line = lines.current[h], fish = catches.current[h];
        const k0 = (now - a.start) / LAND_MS, top = TIP_Y + 12, bx = a.bucket.x, by = 62 + a.bucket.y;
        let x: number, y: number;
        if (k0 < 0.3) { x = hole.x; y = lerp(86, top, ease(k0 / 0.3)); }
        else if (k0 < 0.85) {
          const k = ease((k0 - 0.3) / 0.55), cx = (hole.x + bx) / 2, cy = 14;
          x = (1 - k) ** 2 * hole.x + 2 * (1 - k) * k * cx + k * k * bx;
          y = (1 - k) ** 2 * top + 2 * (1 - k) * k * cy + k * k * by;
        } else { x = bx; y = lerp(by, by + 14, Math.min(1, (k0 - 0.85) / 0.15)); }
        line?.setAttribute("x2", String(k0 < 0.3 ? x : hole.x));
        line?.setAttribute("y2", String(k0 < 0.3 ? y : 84));
        fish?.setAttribute("transform", `translate(${x} ${y}) rotate(${k0 < 0.3 ? Math.sin(now / 45) * 20 : (k0 - 0.3) * 540})`);
        if (fish) fish.style.opacity = k0 >= 1 ? "0" : "1";
        if (k0 >= 1) {
          active.delete(h);
          setLanding((l) => l.map((s, i) => (i === h ? [] : s)));
          a.species.forEach((s) => void recordCatch(s));
        }
      });
      raf = active.size ? requestAnimationFrame(frame) : 0;
    };
    const onCatch = (e: Event) => {
      const { hole, species } = (e as CustomEvent<{ hole: number; species: SpeciesId[] }>).detail;
      if (species.includes("diver")) {
        void recordCatch("diver");
        distance.current = window.innerWidth + 260;
        setBust({ hole, phase: "swear" });
        later(() => setBust({ hole, phase: "arrive" }), 1800);
        later(() => { setBust({ hole, phase: "cuff" }); jail(hole, JAIL_MS); }, 5400);
        later(() => setBust({ hole, phase: "leave" }), 6400);
        later(() => setBust(null), 10_200);
        return;
      }
      if (active.has(hole)) { species.forEach((s) => void recordCatch(s)); return; }
      const player = readGame().player;
      const used = player?.bucket.length ?? 0, owned = player?.buckets ?? 1;
      const bucket = BUCKETS[Math.min(owned - 1, Math.floor(used / BUCKET_SIZE))];
      active.set(hole, { start: performance.now(), species, bucket });
      setLanding((l) => l.map((s, i) => (i === hole ? species : s)));
      if (!raf) raf = requestAnimationFrame(frame);
    };
    bus.addEventListener("catch", onCatch);
    return () => { bus.removeEventListener("catch", onCatch); cancelAnimationFrame(raf); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- refs and timers are stable

  // A shipment: buckets hop onto the rack or trailer, the snowmobile drives off and comes back when the trip is over.
  const saleId = g.sale?.id;
  useEffect(() => {
    if (!saleId) return;
    const player = readGame().player, drive = DRIVE_MS[(player?.snowmobile ?? 1) - 1];
    const shipped = (readGame().sale?.lines ?? []).reduce((n, l) => n + l.count, 0);
    const back = (player?.tripUntil ?? 0) - gameNow();
    distance.current = window.innerWidth + 260;
    setLoaded(Math.min(TRAILER_CARRY[player?.trailer ?? 0], Math.ceil(shipped / BUCKET_SIZE)));
    setSled("loading");
    later(() => setSled("leaving"), 700);
    later(() => setSled("away"), 700 + drive);
    later(() => setSled("returning"), Math.max(700 + drive + 50, back - drive));
    later(() => setSled("parked"), Math.max(700 + 2 * drive + 100, back));
  }, [saleId]); // eslint-disable-line react-hooks/exhaustive-deps -- runs once per sale

  // Reloaded mid-trip: start with the snowmobile away and bring it back on time.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || g.status !== "ready") return;
    restored.current = true;
    const player = readGame().player, left = (player?.tripUntil ?? 0) - gameNow(), drive = DRIVE_MS[(player?.snowmobile ?? 1) - 1];
    if (left <= 0) return;
    distance.current = window.innerWidth + 260;
    setSled("away");
    later(() => setSled("returning"), Math.max(0, left - drive));
    later(() => setSled("parked"), left);
  }, [g.status]); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the record arrives

  const now = useNow();
  const jailed = (i: number) => now > 0 && g.jailedUntil[i] > Date.now();
  const built = DECOR_IDS.filter((d) => (p?.decor[d] ?? 0) > 0);
  return <div className={styles.sky} style={RIG} data-paused={g.paused || undefined}>
    <div className={styles.stars} />
    <div className={styles.shore}>
      <svg viewBox="0 0 1200 26" preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
        <path d="M0 26V18l20-6 8 4 14-12 10 10 16-7 12 8 18-11 12 9 20-5 14 6 22-10 10 7 26-6 18 8 14-9 20 7 16-5 24 8 12-10 18 9 20-4 16 6 22-8 14 7 18-12 12 10 24-5 16 6 20-9 14 8 22-4 18 6 12-11 20 9 16-5 24 7 14-8 18 6 22-10 12 8 20-4 16 6 24-9 14 7 18-5 20 8 16-11 12 9 22-6 18 7 14-8 20 6 24-5 16 7 12-10 22 9 18-4 14 6 20-8 16 7 24-11 12 9 18-5 22 7 14-6 20 5 16-9 18 8 24-4 12 6 20-10 16 8 22-5 14 6 18-7 20 8 16-4 24 6 12-9 18 7 22-3 16 4V26Z" />
      </svg>
    </div>
    <div className={styles.ice} />
    {built.length > 0 && <div className={styles.decor} aria-label="Built on the ice">
      {built.map((d) => <Decor key={d} item={d} level={p!.decor[d]!} />)}
    </div>}
    <svg className={styles.camp} viewBox="0 0 560 96">
      <Shack level={p?.shack ?? 1} />
      {HOLES.map((h, i) => i < holes ? <g key={h.x}>
        <ellipse cx={h.x} cy={84} rx={12} ry={3.6} fill="#f1f6fa" />
        <ellipse cx={h.x} cy={84} rx={8.5} ry={2.5} fill="#0d2232" />
        <text x={h.x + 15} y={92} fontSize={6} fontWeight={700} fill="rgba(20,40,60,.6)">{i + 1}</text>
      </g> : null)}
      {holes < HOLES.length && <Auger cx={HOLES[holes].x} />}
      {HOLES.map((h, i) => i < holes && !jailed(i) ? <g key={h.x}>
        <Angler x={h.x - 22} color={ANGLER_COLORS[i]} />
        <g ref={(el) => { rods.current[i] = el; }} className={styles.rod} style={{ transformOrigin: `${h.x - 11}px 62px` }}>
          <line x1={h.x - 13} y1={64} x2={h.x} y2={TIP_Y} stroke="#16191c" strokeWidth={1.4} />
          <line ref={(el) => { lines.current[i] = el; }} x1={h.x} y1={TIP_Y} x2={h.x} y2={84} stroke="#eef4f9" strokeWidth={0.6} />
        </g>
      </g> : null)}
      {HOLES.map((h, i) => <g key={h.x} ref={(el) => { catches.current[i] = el; }} style={{ opacity: 0 }}>
        {landing[i].map((s, k) => <g key={k} transform={`translate(${k * 5} ${k * 9})`}><MiniCatch species={s} /></g>)}
      </g>)}
      <Buckets items={p?.bucket ?? []} owned={p?.buckets ?? 1} hidden={sled === "loading"} />
      <Sled level={p?.snowmobile ?? 1} trailer={p?.trailer ?? 0} loaded={loaded} phase={sled} distance={distance.current} />
      {bust && <g>
        {bust.phase !== "leave" && <g transform={`translate(${HOLES[bust.hole].x + 12} 58)`}>
          <path d="M0 26V12M3 26V12" stroke="#22262c" strokeWidth={2.6} />
          <path d="M-3 13Q-3 4 1.5 2Q6 4 6 13Z" fill="#22262c" />
          <circle cx={1.5} cy={-1} r={3.4} fill="#22262c" /><rect x={-1.6} y={-2.4} width={4.4} height={2.4} rx={1} fill="#7fd0ef" />
          <rect x={5} y={4} width={3} height={8} rx={1.4} fill="#f2c230" />
          <g className={styles.swear} transform="translate(6 -20)">
            <rect x={0} y={0} width={30} height={11} rx={3} fill="#fff" /><path d="M4 11 2 15 8 11Z" fill="#fff" />
            <text x={15} y={8} fontSize={7} fontWeight={800} textAnchor="middle" fill="#c8352b">#@$%&amp;!</text>
          </g>
        </g>}
        <Police phase={bust.phase} x={Math.max(0, HOLES[bust.hole].x - 96)} distance={distance.current}
          prisoner={bust.phase === "cuff" || bust.phase === "leave" ? ANGLER_COLORS[bust.hole] : null} />
      </g>}
    </svg>
    <div className={styles.snow}><WinterSnowfall paused={g.paused} controls={false} /></div>
    <Hud />
  </div>;
}
