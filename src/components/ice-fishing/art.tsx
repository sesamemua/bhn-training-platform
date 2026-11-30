import type { SpeciesId } from "@/lib/ice-fishing/game";

/**
 * Creature drawings. Underwater art is drawn facing left in jointed pieces
 * (data-rear / data-tail, data-legs-a / -b, data-claws, data-bell /
 * data-tentacles) that the water loop bends every frame; plants mark each
 * swaying part with data-sway and the point it pivots on (data-pivot).
 * Mini art is the catch as it comes out of the hole: hanging from the hook at the origin.
 */
export type Art = "fish" | "crab" | "lobster" | "jelly" | "seaweed" | "lettuce" | "grapes";
export const ART_SIZE: Record<Art, { w: number; h: number }> = {
  fish: { w: 48, h: 20 }, crab: { w: 36, h: 22 }, lobster: { w: 56, h: 24 }, jelly: { w: 26, h: 36 },
  seaweed: { w: 26, h: 46 }, lettuce: { w: 32, h: 18 }, grapes: { w: 24, h: 26 },
};
const ART: Partial<Record<SpeciesId, Art>> = { crab: "crab", lobster: "lobster", jellyfish: "jelly", seaweed: "seaweed", sealettuce: "lettuce", seagrapes: "grapes" };
export const artFor = (s: SpeciesId): Art => ART[s] ?? "fish";
/** On-screen width range in px. */
export const LENGTH: Record<SpeciesId, [number, number]> = {
  perch: [30, 38], walleye: [36, 44], pike: [50, 60], trout: [42, 50], crab: [26, 30], lobster: [44, 50], jellyfish: [22, 26],
  seaweed: [24, 30], sealettuce: [26, 34], seagrapes: [20, 26],
};

type FishId = "perch" | "walleye" | "pike" | "trout";
const LOOK: Record<FishId, { body: string; mark: string; fin: string; back: string; pattern: "bars" | "blotch" | "spots"; snout?: boolean; fork?: boolean; ring?: string }> = {
  perch:   { body: "#c2ac5c", mark: "#4f5a36", fin: "#d4733c", back: "#8f7d3d", pattern: "bars" },
  walleye: { body: "#b9a66e", mark: "#6b6440", fin: "#c9b98a", back: "#7d7146", pattern: "blotch", ring: "#efe6c4" },
  pike:    { body: "#6d8a4c", mark: "#d8deae", fin: "#9a8a4a", back: "#55703a", pattern: "spots", snout: true },
  trout:   { body: "#8d9aa6", mark: "#e3eaee", fin: "#a7b3bc", back: "#6c7883", pattern: "spots", fork: true },
};

function Marks({ look, rear }: { look: (typeof LOOK)[FishId]; rear?: boolean }) {
  if (look.pattern === "bars") return <path d={rear ? "M25 5v10M29.5 6.6v6.8" : "M14 4.5v11M19 4.2v11.6"} stroke={look.mark} strokeWidth={1.5} />;
  if (look.pattern === "blotch") return rear
    ? <g fill={look.mark} opacity={0.7}><ellipse cx={26} cy={8.5} rx={1.8} ry={1.2} /><ellipse cx={30} cy={11} rx={1.4} ry={1} /></g>
    : <g fill={look.mark} opacity={0.7}><ellipse cx={15} cy={8} rx={2.2} ry={1.4} /><ellipse cx={19} cy={12} rx={1.8} ry={1.2} /></g>;
  const dots = rear ? [[25, 8], [28, 11.4], [31, 9]] : [[12, 8], [15, 11.6], [18, 7], [20.5, 12]];
  return <g fill={look.mark}>{dots.map(([x, y]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx={1.1} ry={0.7} />)}</g>;
}

export function CreatureArt({ species }: { species: SpeciesId }) {
  const kind = artFor(species), { w, h } = ART_SIZE[kind];
  if (kind === "seaweed") return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ overflow: "visible" }}>
    <g data-sway="" data-pivot="13 46"><path d="M12 46C10 36 4 30 5 20S9 8 6 3C10 8 12 15 11 24S14 38 13 46Z" fill="#477d36" /></g>
    <g data-sway="" data-pivot="13 46"><path d="M14 46C17 37 22 31 21 22S17 10 21 6C23 12 24 19 22 27S16 39 15 46Z" fill="#3f7330" /></g>
    <g data-sway="" data-pivot="13 46">
      <path d="M13 46C14 34 10 26 13 16S17 4 14 0C18 6 18 14 16 22S15 36 14 46Z" fill="#5d9a45" />
      <path d="M13.6 44C14 34 12.4 26 14.4 16S16 6 15 2" stroke="#8cc46a" strokeWidth={0.6} fill="none" />
    </g>
    <ellipse cx={13} cy={45.4} rx={4} ry={1.6} fill="#3b4a2c" />
  </svg>;
  if (kind === "lettuce") return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ overflow: "visible" }}>
    <g data-sheet="">
      <path d="M2 10C4 4 9 2 14 4S22 1 27 4 31 10 29 13 22 17 16 15 7 17 4 15 1 13 2 10Z" fill="rgba(143,209,106,.85)" stroke="rgba(196,240,160,.9)" strokeWidth={0.6} />
      <path d="M5 10C10 8 15 9 20 8S26 7 28 9M8 13C12 11 17 12 22 11" stroke="rgba(214,248,190,.7)" strokeWidth={0.6} fill="none" />
    </g>
  </svg>;
  if (kind === "grapes") return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ overflow: "visible" }}>
    <path d="M2 25.2H22" stroke="#3f7a3a" strokeWidth={1.6} strokeLinecap="round" />
    {([[6, 5, 9], [12, 12, 4], [18, 19, 10]] as const).map(([x, tipX, tipY]) => <g key={x} data-sway="" data-pivot={`${x} 25`}>
      <path d={`M${x} 25L${tipX} ${tipY}`} stroke="#3f7a3a" strokeWidth={1} />
      {Array.from({ length: 6 }, (_, i) => { const k = (i + 1) / 7, bx = x + (tipX - x) * k, by = 25 + (tipY - 25) * k; return <g key={i}>
        <circle cx={bx - 1.4} cy={by} r={1.6} fill="#69c35f" /><circle cx={bx + 1.4} cy={by - 0.8} r={1.6} fill="#5fb85a" />
        <circle cx={bx - 1.8} cy={by - 0.5} r={0.5} fill="#c9f2b8" />
      </g>; })}
    </g>)}
  </svg>;
  if (kind === "crab") return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h}>
    <g data-legs-a="" stroke="#9e3522" strokeWidth={1.4} strokeLinecap="round" fill="none"><path d="M11 13 6 16 4 21M12 14.5 8 18 7 22M13.5 15.5 11 19 10.5 22" /></g>
    <g data-legs-b="" stroke="#9e3522" strokeWidth={1.4} strokeLinecap="round" fill="none"><path d="M25 13 30 16 32 21M24 14.5 28 18 29 22M22.5 15.5 25 19 25.5 22" /></g>
    <g data-claws="">
      <path d="M10 10 5 6M26 10 31 6" stroke="#b8412a" strokeWidth={1.8} strokeLinecap="round" />
      <path d="M5 6C1 6 .5 2 3 1.2 3.8 3 5.6 3.4 6.4 2.6 7 4.8 6.6 6 5 6ZM31 6C35 6 35.5 2 33 1.2 32.2 3 30.4 3.4 29.6 2.6 29 4.8 29.4 6 31 6Z" fill="#d9573a" />
    </g>
    <ellipse cx={18} cy={12} rx={10} ry={6.2} fill="#cf4b2f" />
    <ellipse cx={16} cy={10} rx={5} ry={2} fill="#e0694c" opacity={0.6} />
    <path d="M15 7V4.5M21 7V4.5" stroke="#7a2a1c" strokeWidth={1} />
    <circle cx={15} cy={4} r={1.1} fill="#1c1c1c" /><circle cx={21} cy={4} r={1.1} fill="#1c1c1c" />
  </svg>;
  if (kind === "lobster") return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h}>
    <path d="M9 9C5 4 3 2 1 1M10 9.5C7 6 6 4.5 5.5 2" stroke="#8a2c20" strokeWidth={0.8} fill="none" />
    <g data-legs-a="" stroke="#8a2c20" strokeWidth={1.2} strokeLinecap="round"><path d="M18 15 16 21M24 15.5 23 21.5" /></g>
    <g data-legs-b="" stroke="#8a2c20" strokeWidth={1.2} strokeLinecap="round"><path d="M21 15.4 20 21.4M27 15.4 27 21.4" /></g>
    <g data-claws="">
      <path d="M14 11 8 8M14 13 8 15.5" stroke="#a8382a" strokeWidth={2} strokeLinecap="round" />
      <path d="M8 8C3 8.4 1 6 2.4 4.2 4 5.6 6 5.6 7 4.8 8.6 6 8.8 7.2 8 8ZM8 15.5C3 15.2 1 17.6 2.4 19.4 4 18 6 18 7 18.8 8.6 17.6 8.8 16.4 8 15.5Z" fill="#c2412f" />
    </g>
    <path d="M30 7.8H45C47 8.8 47.5 10.5 47.5 12S47 15.2 45 16.2H30Z" fill="#a8352a" />
    <path d="M34 8v8M38 8.2v7.6M42 8.6v6.8" stroke="#8a2c20" strokeWidth={0.8} />
    <path d="M47 12 55 6.5 54 12 55 17.5Z" fill="#c2412f" />
    <path d="M10 12C10 8.6 14 7.4 20 7.4H30V16.6H20C14 16.6 10 15.4 10 12Z" fill="#b23a2a" />
    <circle cx={12.5} cy={10} r={1.1} fill="#1c1c1c" />
  </svg>;
  if (kind === "jelly") return <svg viewBox={`0 0 ${w} ${h}`} width={w} height={h} style={{ overflow: "visible" }}>
    <g data-tentacles="" stroke="rgba(240,170,230,.75)" strokeWidth={1} fill="none" strokeLinecap="round">
      <path d="M6 13C5 18 8 21 6 26S7 32 6 35M11 14C10 19 13 23 11 28S12 33 11 35M15 14C16 19 13 23 15 28S14 33 15 35M20 13C21 18 18 21 20 26S19 32 20 35" />
    </g>
    <g data-bell="">
      <path d="M1.5 13C1.5 5.5 7 1 13 1S24.5 5.5 24.5 13C20 15 6 15 1.5 13Z" fill="rgba(231,150,216,.55)" stroke="rgba(250,200,240,.8)" strokeWidth={0.8} />
      <path d="M6 9C7 5.5 10 3.6 13 3.6" stroke="rgba(255,235,250,.8)" strokeWidth={1.2} fill="none" strokeLinecap="round" />
      <path d="M8 12C9 9.5 11 8.5 13 8.5S17 9.5 18 12" stroke="rgba(214,110,196,.6)" strokeWidth={1} fill="none" />
    </g>
  </svg>;
  const look = LOOK[species as FishId];
  return <svg viewBox="0 0 48 20" width={48} height={20} style={{ overflow: "visible" }}>
    <g data-rear="">
      <path d="M21 4.2C27 4.8 32 7.6 36 9.2V10.8C32 12.4 27 15.2 21 15.8Z" fill={look.body} />
      <Marks look={look} rear />
      <path d="M24 5 27 2.4 32 5.4 30 7Z" fill={look.back} />
      <g data-tail=""><path d={look.fork ? "M35 10 47 2 41.5 10 47 18Z" : "M35 10 46.5 3.5 43.5 10 46.5 16.5Z"} fill={look.body} /></g>
    </g>
    <path d={look.snout ? "M.5 10.6C4 8.2 12 4.6 22 4.4V15.6C12 15.4 4 13 .5 10.6Z" : "M3 10C8 4 15 3.6 22 4.2V15.8C15 16.4 8 16 3 10Z"} fill={look.body} />
    <Marks look={look} />
    <path d="M12 4.6 15 .6 22 1.2 23 4.6Z" fill={look.back} />
    <path d="M14 14 17 18.5 19 15Z" fill={look.fin} />
    {look.ring && <circle cx={7.5} cy={9} r={2.3} fill={look.ring} />}
    <circle cx={look.snout ? 5 : 7.5} cy={look.snout ? 9.6 : 9} r={1.3} fill="#1c1c1c" />
  </svg>;
}

/** The catch as it comes up out of a hole in the header: nose up, mouth at (0, 0). */
export function MiniCatch({ species }: { species: SpeciesId }) {
  if (species === "seaweed") return <path d="M0 0C2 4-1 8 1 13S-1 18 0 20C-2 16-3 12-1 8S-2 3 0 0Z" fill="#4f8a3c" />;
  if (species === "sealettuce") return <path d="M0 0C3 2 5 6 3 10S-3 12-4 8-2 2 0 0Z" fill="#8fd16a" />;
  if (species === "seagrapes") return <g>
    <path d="M0 0V11" stroke="#3f7a3a" strokeWidth={0.8} />
    {[2, 4.2, 6.4, 8.6, 10.8].map((y) => <g key={y}><circle cx={-1.2} cy={y} r={1.3} fill="#69c35f" /><circle cx={1.2} cy={y - 0.6} r={1.3} fill="#5fb85a" /></g>)}
  </g>;
  if (species === "crab") return <g>
    <path d="M-3 4-6 7M3 4 6 7M-3 5.5-5.5 9M3 5.5 5.5 9" stroke="#9e3522" strokeWidth={0.8} />
    <ellipse cx={0} cy={4} rx={4} ry={2.8} fill="#cf4b2f" />
    <circle cx={-4.4} cy={1.2} r={1.4} fill="#d9573a" /><circle cx={4.4} cy={1.2} r={1.4} fill="#d9573a" />
  </g>;
  if (species === "lobster") return <g>
    <circle cx={-3} cy={0.4} r={1.5} fill="#c2412f" /><circle cx={3} cy={0.4} r={1.5} fill="#c2412f" />
    <rect x={-2} y={1} width={4} height={6} rx={2} fill="#b23a2a" />
    <rect x={-1.6} y={6.5} width={3.2} height={5} rx={1} fill="#a8352a" />
    <path d="M0 11 3 14.2H-3Z" fill="#c2412f" />
  </g>;
  const color = { perch: "#c2ac5c", walleye: "#b9a66e", pike: "#6d8a4c", trout: "#8d9aa6", jellyfish: "#e796d8" }[species];
  return <g>
    <path d="M0 0C2.6 1.5 2.6 7 0 9.6-2.6 7-2.6 1.5 0 0ZM0 9 2.8 13.2 0 12-2.8 13.2Z" fill={color} />
    <path d="M-1.8 3.5h3.6M-2 6h4" stroke="rgba(40,50,30,.55)" strokeWidth={0.8} />
  </g>;
}
