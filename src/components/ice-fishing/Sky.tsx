"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { WinterSnowfall } from "@/components/design-system/WinterSnowfall";
import { BUCKET_CAPACITY, isPlant, money, type SpeciesId } from "@/lib/ice-fishing/game";
import { MiniCatch } from "./art";
import { ANGLER_COLORS, BUCKET_X, HOLES, RIG, TIP_Y } from "./layout";
import { bus, ensureLoaded, gameNow, readGame, recordCatch, setPlantsOnly, ship, togglePause, useGame, useNow } from "./store";
import styles from "./ice-fishing.module.css";

/**
 * The header half of the ice-fishing game: a frozen lake at dusk with the
 * player's shack, snowmobile, bucket, holes and anglers drawn from their saved
 * levels, plus the BHN credit panel in the top-right corner. Catches arrive
 * from the water band on the bus and are tossed into the bucket here.
 */
const SLED_COLORS = ["#f1b51c", "#e2462f", "#2f7fd6", "#2b3036"];
const DRIVE_MS = 2400;
const LAND_MS = 2200;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);
type SledPhase = "parked" | "loading" | "leaving" | "away" | "returning";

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

function Sled({ level, phase, distance }: { level: number; phase: SledPhase; distance: number }) {
  const style: CSSProperties =
    phase === "leaving" ? { transform: `translateX(${-distance}px)`, transition: `transform ${DRIVE_MS}ms cubic-bezier(.55,0,.85,.4)` }
    : phase === "away" ? { transform: `translateX(${-distance}px) scaleX(-1)` }
    : phase === "returning" ? { transform: "translateX(0) scaleX(-1)", transition: `transform ${DRIVE_MS}ms cubic-bezier(.15,.6,.45,1)` }
    : {};
  const loaded = phase === "loading" || phase === "leaving" || phase === "away";
  return <g className={styles.sled} style={style}>
    <path d="M108 89H132M108 89q-4 0-4-4M122 89l3-7" fill="none" stroke="#22262b" strokeWidth={2} strokeLinecap="round" />
    <rect x={134} y={82} width={30} height={7} rx={3.5} fill="#22262b" />
    {[138, 149, 160].map((x) => <circle key={x} cx={x} cy={85.5} r={2} fill="#5b636b" />)}
    <path d="M112 83C114 76 120 73 128 73L144 72L150 76H164L166 83Z" fill={SLED_COLORS[level - 1]} />
    {level >= 3 && <path d="M118 79H162" stroke="rgba(255,255,255,.55)" strokeWidth={1.2} />}
    <path d="M124 73 129 65.5 134 66.5 131 73Z" fill="rgba(200,230,255,.75)" />
    <rect x={140} y={69.5} width={20} height={4} rx={2} fill="#1d2630" />
    <rect x={158} y={71} width={10} height={2} fill="#3a4148" />
    <circle cx={114.5} cy={80} r={1.4} fill="#fff4c2" />
    {/* Driver */}
    <path d="M142 71 136 76" stroke="#1d2630" strokeWidth={3} strokeLinecap="round" />
    <path d="M140 72Q139 61 147 58Q155 61 154 72Z" fill="#2e5f86" />
    <line x1={143} y1={63} x2={133.5} y2={68.5} stroke="#2e5f86" strokeWidth={3} strokeLinecap="round" />
    <line x1={131} y1={70} x2={136} y2={67.5} stroke="#1d2630" strokeWidth={1.6} strokeLinecap="round" />
    <circle cx={146} cy={53} r={5.5} fill="#2e5f86" /><circle cx={145} cy={53} r={3.9} fill="#ece4d5" /><circle cx={144.5} cy={53} r={2.5} fill="#c39276" />
    {loaded && <g className={phase === "loading" ? styles.hop : undefined}>
      <rect x={158} y={61} width={11} height={10} rx={1.2} fill="#3f6f99" />
      <rect x={157.4} y={60} width={12.2} height={2} rx={0.9} fill="#5d8db8" />
    </g>}
  </g>;
}

function Bucket({ items, hidden }: { items: SpeciesId[]; hidden: boolean }) {
  const count = items.length, full = count >= BUCKET_CAPACITY, w = full ? 42 : 28;
  if (hidden) return null;
  return <g className={styles.bucket} role="button" tabIndex={0}
    aria-label={full ? "Bucket full: ship it on the snowmobile" : `Bucket ${count} of ${BUCKET_CAPACITY}: ship it on the snowmobile`}
    onClick={() => void ship()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); void ship(); } }}>
    <rect x={BUCKET_X - w / 2} y={56} width={w} height={11} rx={3} fill={full ? "#d99a1e" : "rgba(8,22,34,.85)"} />
    <text x={BUCKET_X} y={63.6} textAnchor="middle" fontSize={7} fontWeight={700} fill={full ? "#2a1a00" : "#e4f1f8"}>{full ? "Full · ship" : `${count}/${BUCKET_CAPACITY}`}</text>
    <g className={styles.fresh}>
      {/* The last three things in: a tail for a fish, a frond for a sea vegetable. */}
      {items.slice(-3).map((sp, i) => { const cx = BUCKET_X - 3 + i * 3; return isPlant(sp)
        ? <path key={i} d={`M${cx} 70.5C${cx - 1.6} 68 ${cx + 1.4} 66 ${cx - 0.4} 62.5C${cx + 1.8} 65 ${cx + 0.6} 68 ${cx + 1} 70.5Z`} fill="#5d9a45" />
        : <polygon key={i} fill="#b39d55" points={`${cx - 0.8},70 ${cx + 0.8},70 ${cx + 0.6},66.6 ${cx + 2.8},64 ${cx},65.4 ${cx - 2.8},64 ${cx - 0.6},66.6`} />; })}
      <rect className={styles.bucketBody} x={BUCKET_X - 7} y={70} width={14} height={12} rx={1.5} fill="#3f6f99" />
      <rect x={BUCKET_X - 7.8} y={69} width={15.6} height={2.2} rx={1} fill="#5d8db8" />
    </g>
  </g>;
}

function Hud() {
  const g = useGame(), now = useNow(), p = g.player;
  const away = p?.tripUntil != null && now > 0 && p.tripUntil > now;
  const count = p?.bucket.length ?? 0;
  const status = g.status === "loading" ? "Loading your record…"
    : g.status === "error" ? g.note ?? "Couldn't load your record."
    : g.note ?? (count >= BUCKET_CAPACITY ? "Bucket full — click it to ship" : away ? `Snowmobile back in ${Math.ceil((p!.tripUntil! - now) / 1000)} s` : g.paused ? "Paused" : `Bucket ${count}/${BUCKET_CAPACITY} · click a line to fish`);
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
  </div>;
}

export function IceFishingSky() {
  const g = useGame(), p = g.player;
  const holes = p?.holes ?? 1;
  const [landing, setLanding] = useState<(SpeciesId | null)[]>([null, null, null, null]);
  const [sled, setSled] = useState<SledPhase>("parked");
  const distance = useRef(1600);
  const lines = useRef<(SVGLineElement | null)[]>([]);
  const catches = useRef<(SVGGElement | null)[]>([]);
  const rods = useRef<(SVGGElement | null)[]>([]);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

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

  // A catch: up out of the hole to the rod tip, unhooked, tossed into the bucket.
  useEffect(() => {
    const active = new Map<number, { start: number; species: SpeciesId }>();
    let raf = 0;
    const frame = (now: number) => {
      active.forEach((a, h) => {
        const hole = HOLES[h], line = lines.current[h], fish = catches.current[h];
        const p = (now - a.start) / LAND_MS, top = TIP_Y + 12;
        let x: number, y: number;
        if (p < 0.3) { x = hole.x; y = lerp(86, top, ease(p / 0.3)); }
        else if (p < 0.85) {
          const k = ease((p - 0.3) / 0.55), cx = (hole.x + BUCKET_X) / 2, cy = 14;
          x = (1 - k) ** 2 * hole.x + 2 * (1 - k) * k * cx + k * k * BUCKET_X;
          y = (1 - k) ** 2 * top + 2 * (1 - k) * k * cy + k * k * 62;
        } else { x = BUCKET_X; y = lerp(62, 76, Math.min(1, (p - 0.85) / 0.15)); }
        line?.setAttribute("x2", String(p < 0.3 ? x : hole.x));
        line?.setAttribute("y2", String(p < 0.3 ? y : 84));
        fish?.setAttribute("transform", `translate(${x} ${y}) rotate(${p < 0.3 ? Math.sin(now / 45) * 20 : (p - 0.3) * 540})`);
        if (fish) fish.style.opacity = p >= 1 ? "0" : "1";
        if (p >= 1) {
          active.delete(h);
          setLanding((l) => l.map((s, i) => (i === h ? null : s)));
          recordCatch(a.species);
        }
      });
      raf = active.size ? requestAnimationFrame(frame) : 0;
    };
    const onCatch = (e: Event) => {
      const { hole, species } = (e as CustomEvent<{ hole: number; species: SpeciesId }>).detail;
      if (active.has(hole)) { recordCatch(species); return; }
      active.set(hole, { start: performance.now(), species });
      setLanding((l) => l.map((s, i) => (i === hole ? species : s)));
      if (!raf) raf = requestAnimationFrame(frame);
    };
    bus.addEventListener("catch", onCatch);
    return () => { bus.removeEventListener("catch", onCatch); cancelAnimationFrame(raf); };
  }, []);

  // A shipment: the bucket hops onto the rack, the snowmobile drives off and comes back when the trip is over.
  const saleId = g.sale?.id;
  useEffect(() => {
    if (!saleId) return;
    const back = (readGame().player?.tripUntil ?? 0) - gameNow();
    distance.current = window.innerWidth + 240;
    setSled("loading");
    timers.current.push(
      setTimeout(() => setSled("leaving"), 700),
      setTimeout(() => setSled("away"), 700 + DRIVE_MS),
      setTimeout(() => setSled("returning"), Math.max(700 + DRIVE_MS + 50, back - DRIVE_MS)),
      setTimeout(() => setSled("parked"), Math.max(700 + 2 * DRIVE_MS + 100, back)),
    );
  }, [saleId]);

  // Reloaded mid-trip: start with the snowmobile away and bring it back on time.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || g.status !== "ready") return;
    restored.current = true;
    const left = (readGame().player?.tripUntil ?? 0) - gameNow();
    if (left <= 0) return;
    distance.current = window.innerWidth + 240;
    setSled("away");
    timers.current.push(setTimeout(() => setSled("returning"), Math.max(0, left - DRIVE_MS)), setTimeout(() => setSled("parked"), left));
  }, [g.status]);

  return <div className={styles.sky} style={RIG} data-paused={g.paused || undefined}>
    <div className={styles.stars} />
    <div className={styles.shore}>
      <svg viewBox="0 0 1200 26" preserveAspectRatio="none" fill="currentColor" aria-hidden="true">
        <path d="M0 26V18l20-6 8 4 14-12 10 10 16-7 12 8 18-11 12 9 20-5 14 6 22-10 10 7 26-6 18 8 14-9 20 7 16-5 24 8 12-10 18 9 20-4 16 6 22-8 14 7 18-12 12 10 24-5 16 6 20-9 14 8 22-4 18 6 12-11 20 9 16-5 24 7 14-8 18 6 22-10 12 8 20-4 16 6 24-9 14 7 18-5 20 8 16-11 12 9 22-6 18 7 14-8 20 6 24-5 16 7 12-10 22 9 18-4 14 6 20-8 16 7 24-11 12 9 18-5 22 7 14-6 20 5 16-9 18 8 24-4 12 6 20-10 16 8 22-5 14 6 18-7 20 8 16-4 24 6 12-9 18 7 22-3 16 4V26Z" />
      </svg>
    </div>
    <div className={styles.ice} />
    <svg className={styles.camp} viewBox="0 0 480 96">
      <Shack level={p?.shack ?? 1} />
      {HOLES.map((h, i) => i < holes ? <g key={h.x}>
        <ellipse cx={h.x} cy={84} rx={12} ry={3.6} fill="#f1f6fa" />
        <ellipse cx={h.x} cy={84} rx={8.5} ry={2.5} fill="#0d2232" />
        <text x={h.x + 15} y={92} fontSize={6} fontWeight={700} fill="rgba(20,40,60,.6)">{i + 1}</text>
      </g> : null)}
      {holes < HOLES.length && <Auger cx={HOLES[holes].x} />}
      {HOLES.map((h, i) => i < holes ? <g key={h.x}>
        <Angler x={h.x - 22} color={ANGLER_COLORS[i]} />
        <g ref={(el) => { rods.current[i] = el; }} className={styles.rod} style={{ transformOrigin: `${h.x - 11}px 62px` }}>
          <line x1={h.x - 13} y1={64} x2={h.x} y2={TIP_Y} stroke="#16191c" strokeWidth={1.4} />
          <line ref={(el) => { lines.current[i] = el; }} x1={h.x} y1={TIP_Y} x2={h.x} y2={84} stroke="#eef4f9" strokeWidth={0.6} />
        </g>
      </g> : null)}
      {HOLES.map((h, i) => <g key={h.x} ref={(el) => { catches.current[i] = el; }} style={{ opacity: 0 }}>
        {landing[i] && <MiniCatch species={landing[i]!} />}
      </g>)}
      <Bucket items={p?.bucket ?? []} hidden={sled === "loading"} />
      <Sled level={p?.snowmobile ?? 1} phase={sled} distance={distance.current} />
    </svg>
    <div className={styles.snow}><WinterSnowfall paused={g.paused} controls={false} /></div>
    <Hud />
  </div>;
}
