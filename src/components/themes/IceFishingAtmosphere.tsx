"use client";
/**
 * Ice Fishing atmosphere — a band of lake water under the ice along the
 * bottom of the screen: perch drifting past, bubbles rising to the ice,
 * one jigging line down through a hole. Same mounting contract as the
 * other atmospheres: fixed, pointer-events-none, aria-hidden, nothing at
 * all for any other theme, and nothing moving under
 * prefers-reduced-motion (the palette stays).
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTheme } from "@/components/ui/ThemeProvider";

const FISH_COUNT = 5;
const BUBBLE_COUNT = 14;
const CAPTIONS = [
  "thirty centimetres of clear black ice",
  "the auger biting through",
  "a tip-up flag goes up",
  "the heater ticking in the hut",
  "perch at twelve feet",
  "ice booming as it settles",
  "thermos coffee, slow afternoon",
  "a lantern on the lake after dark",
];

/** Prefers-reduced-motion, read as a live value rather than set from an effect. */
function useReducedMotion() {
  return useSyncExternalStore(
    (on) => { const mq = window.matchMedia("(prefers-reduced-motion: reduce)"); mq.addEventListener("change", on); return () => mq.removeEventListener("change", on); },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => true,
  );
}
/** A fixed scatter (0–1) for item i, property k: varied, but the same on every render. */
const scatter = (i: number, k: number) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };

export function IceFishingAtmosphere() {
  const { theme } = useTheme();
  const isActive = theme === "icefishing";
  const reducedMotion = useReducedMotion();
  const [captionIdx, setCaptionIdx] = useState(0);

  useEffect(() => {
    if (!isActive || reducedMotion) return;
    const id = setInterval(() => setCaptionIdx((i) => (i + 1) % CAPTIONS.length), 18_000);
    return () => clearInterval(id);
  }, [isActive, reducedMotion]);

  const fish = useMemo(
    () => Array.from({ length: FISH_COUNT }, (_, i) => ({
      id: i,
      depth: 5 + scatter(i, 1) * 7,          // vh above the bottom edge, clear of the caption
      delay: scatter(i, 2) * -60,            // negative: already mid-swim on load
      duration: 38 + scatter(i, 3) * 30,
      size: 22 + scatter(i, 4) * 18,
      reverse: scatter(i, 5) < 0.5,
    })),
    [],
  );
  const bubbles = useMemo(
    () => Array.from({ length: BUBBLE_COUNT }, (_, i) => ({
      id: i,
      left: scatter(i, 6) * 100,
      delay: scatter(i, 7) * 12,
      duration: 5 + scatter(i, 8) * 6,
      size: 3 + scatter(i, 9) * 5,
    })),
    [],
  );

  if (!isActive || reducedMotion) return null;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[1] overflow-hidden">
      <div className="icefish-water" />
      <div className="icefish-ice" />
      {bubbles.map((b) => (
        <span key={b.id} className="icefish-bubble"
          style={{ left: `${b.left}%`, width: b.size, height: b.size, animationDelay: `${b.delay}s`, animationDuration: `${b.duration}s` }} />
      ))}
      {fish.map((f) => (
        <span key={f.id} className={`icefish-fish${f.reverse ? " icefish-fish-reverse" : ""}`}
          style={{ bottom: `${f.depth}vh`, width: f.size, animationDelay: `${f.delay}s`, animationDuration: `${f.duration}s` }}>
          <svg viewBox="0 0 40 16" width="100%" fill="currentColor"><path d="M2 8C8 1.5 23 1.5 30 8 23 14.5 8 14.5 2 8ZM29 8 38 2.5 36 8 38 13.5Z" /></svg>
        </span>
      ))}
      <div className="icefish-rig"><span className="icefish-line" /><span className="icefish-lure" /></div>
      <div className="seasonal-caption icefish-caption">
        <span key={captionIdx} className="seasonal-caption-text">{CAPTIONS[captionIdx]}</span>
      </div>
    </div>
  );
}
