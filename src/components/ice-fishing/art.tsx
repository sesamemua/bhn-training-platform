import { SPECIES, type SpeciesId } from "@/lib/ice-fishing/game";

/**
 * Creature drawings. Underwater art faces left and is drawn in jointed parts the
 * water loop moves every frame: data-rear / data-tail (fish), data-mantle /
 * data-arms (squid), data-legs-a / -b and data-claws (crab, lobster, shrimp),
 * data-fringe (flounder), data-spines (urchin), data-bell / data-tentacles
 * (jellyfish), data-fins (diver), and data-sway + data-pivot for anything that
 * sways about a point (octopus arms, plants). Mini art is the catch coming out
 * of the hole: hanging from the hook at the origin.
 */
export type Art = "fish" | "squid" | "crab" | "lobster" | "octopus" | "shrimp" | "flounder" | "urchin" | "jelly" | "diver"
  | "kelp" | "wakame" | "dulse" | "moss" | "grapes" | "sheet"
  | "trilobite" | "horseshoe" | "ammonite" | "anomalocaris" | "plesiosaur" | "spaghetti" | "wrack" | "samphire";
export const ART_SIZE: Record<Art, { w: number; h: number }> = {
  fish: { w: 48, h: 20 }, squid: { w: 50, h: 18 }, crab: { w: 36, h: 22 }, lobster: { w: 56, h: 24 }, octopus: { w: 40, h: 30 },
  shrimp: { w: 28, h: 14 }, flounder: { w: 40, h: 14 }, urchin: { w: 22, h: 16 }, jelly: { w: 26, h: 36 }, diver: { w: 60, h: 22 },
  kelp: { w: 26, h: 46 }, wakame: { w: 24, h: 34 }, dulse: { w: 24, h: 22 }, moss: { w: 24, h: 18 }, grapes: { w: 24, h: 26 }, sheet: { w: 32, h: 18 },
  trilobite: { w: 26, h: 12 }, horseshoe: { w: 34, h: 14 }, ammonite: { w: 30, h: 26 }, anomalocaris: { w: 50, h: 18 }, plesiosaur: { w: 80, h: 30 },
  spaghetti: { w: 30, h: 50 }, wrack: { w: 26, h: 30 }, samphire: { w: 22, h: 24 },
};
const ART: Partial<Record<SpeciesId, Art>> = {
  squid: "squid", crab: "crab", lobster: "lobster", octopus: "octopus", shrimp: "shrimp", flounder: "flounder", urchin: "urchin",
  jellyfish: "jelly", diver: "diver", seaweed: "kelp", wakame: "wakame", dulse: "dulse", irishmoss: "moss", seagrapes: "grapes",
  sealettuce: "sheet", nori: "sheet",
  trilobite: "trilobite", horseshoecrab: "horseshoe", ammonite: "ammonite", anomalocaris: "anomalocaris", plesiosaur: "plesiosaur",
  seaspaghetti: "spaghetti", bladderwrack: "wrack", hijiki: "moss", arame: "dulse", agarweed: "moss", samphire: "samphire",
};
export const artFor = (s: SpeciesId): Art => ART[s] ?? "fish";
/** On-screen width range in px. */
export const LENGTH: Record<SpeciesId, [number, number]> = {
  herring: [22, 28], perch: [30, 38], mackerel: [32, 40], walleye: [36, 44], pike: [50, 60], salmon: [44, 52], trout: [42, 50],
  cod: [40, 48], tuna: [60, 72], sturgeon: [80, 96], squid: [36, 44], octopus: [34, 40], shrimp: [18, 22], crab: [26, 30],
  lobster: [44, 50], flounder: [34, 40], urchin: [18, 22], jellyfish: [22, 26], diver: [58, 64],
  seaweed: [24, 30], wakame: [22, 28], dulse: [22, 26], irishmoss: [22, 26], seagrapes: [20, 26], sealettuce: [26, 34], nori: [26, 32],
  trilobite: [24, 30], horseshoecrab: [32, 38], ammonite: [30, 36], anomalocaris: [58, 68], coelacanth: [72, 86], dunkleosteus: [110, 130],
  plesiosaur: [130, 150], megalodon: [150, 175],
  seaspaghetti: [26, 32], bladderwrack: [24, 30], hijiki: [20, 24], arame: [22, 26], agarweed: [22, 26], samphire: [20, 24],
  orca: [150, 180],
};

// ── Fish: one jointed body, many looks ───────────────────────────
type Shape = "normal" | "snout" | "deep" | "long" | "armor" | "shark" | "whale";
type Pattern = "bars" | "blotch" | "spots" | "waves" | "plain" | "finlets" | "scutes" | "plates" | "gills" | "orca";
type FishId = "herring" | "perch" | "mackerel" | "walleye" | "pike" | "salmon" | "trout" | "cod" | "tuna" | "sturgeon" | "coelacanth" | "dunkleosteus" | "megalodon" | "orca";
interface Look { body: string; belly: string; mark: string; fin: string; back: string; pattern: Pattern; shape?: Shape; tail?: "fork" | "crescent" | "shark" | "lobed"; ring?: string; barbel?: boolean }
const LOOK: Record<FishId, Look> = {
  herring:  { body: "#8fa8bc", belly: "#dfe8ee", mark: "#5d7891", fin: "#b9c8d4", back: "#5d7891", pattern: "plain", tail: "fork" },
  perch:    { body: "#c2ac5c", belly: "#e8dca8", mark: "#4f5a36", fin: "#d4733c", back: "#8f7d3d", pattern: "bars" },
  mackerel: { body: "#3f7f8f", belly: "#dfeaf0", mark: "#1f3540", fin: "#9fb7c0", back: "#2e5966", pattern: "waves", tail: "fork" },
  walleye:  { body: "#b9a66e", belly: "#ece4c4", mark: "#6b6440", fin: "#c9b98a", back: "#7d7146", pattern: "blotch", ring: "#efe6c4" },
  pike:     { body: "#6d8a4c", belly: "#d9dfb6", mark: "#d8deae", fin: "#9a8a4a", back: "#55703a", pattern: "spots", shape: "snout" },
  salmon:   { body: "#9aa8b4", belly: "#f0d6d0", mark: "#3a4048", fin: "#b8a0a0", back: "#6f7f8c", pattern: "spots" },
  trout:    { body: "#8d9aa6", belly: "#e2e8ec", mark: "#e3eaee", fin: "#a7b3bc", back: "#6c7883", pattern: "spots", tail: "fork" },
  cod:      { body: "#9c9566", belly: "#e6e2c8", mark: "#6e6844", fin: "#b3ad84", back: "#7d7650", pattern: "blotch", barbel: true },
  tuna:     { body: "#2f4f7a", belly: "#d8e2ea", mark: "#f2c94c", fin: "#f2c94c", back: "#1f3550", pattern: "finlets", shape: "deep", tail: "crescent" },
  sturgeon: { body: "#6f7a80", belly: "#c9cfd2", mark: "#e3e6e8", fin: "#5d676d", back: "#4f585e", pattern: "scutes", shape: "long", tail: "shark", barbel: true },
  coelacanth:   { body: "#2f4a6b", belly: "#4d6a8a", mark: "#e9f0f6", fin: "#2a4060", back: "#24394f", pattern: "spots", tail: "lobed" },
  dunkleosteus: { body: "#5f6670", belly: "#a9afb6", mark: "#3a3f46", fin: "#4d535b", back: "#474d55", pattern: "plates", shape: "armor", tail: "shark" },
  megalodon:    { body: "#6d7f8e", belly: "#e6ecef", mark: "rgba(30,40,50,.5)", fin: "#5d6e7c", back: "#5d6e7c", pattern: "gills", shape: "shark", tail: "crescent" },
  orca:         { body: "#1b1e22", belly: "#f2f4f6", mark: "#f2f4f6", fin: "#1b1e22", back: "#1b1e22", pattern: "orca", shape: "whale", tail: "fork" },
};
const FRONT: Record<Shape, string> = {
  normal: "M3 10C8 4 15 3.6 22 4.2V15.8C15 16.4 8 16 3 10Z",
  snout: "M.5 10.6C4 8.2 12 4.6 22 4.4V15.6C12 15.4 4 13 .5 10.6Z",
  deep: "M3 10.5C7 2.5 15 1.6 22 2.4V17.6C15 18.4 7 17.5 3 10.5Z",
  long: "M0 10.4C4 8.8 12 6.4 22 6V14.6C12 14.4 4 12.2 0 10.4Z",
  armor: "M2 11C2.4 4 10 1.4 22 2.6V18C10 19.6 2.4 17.6 2 11Z",
  shark: "M0 10.6C5 6.6 13 4 22 3.8V16.2C13 16 5 14 0 10.6Z",
  whale: "M1 11C4 4.5 13 3 22 3.2V17.2C13 17.6 4 16.6 1 11Z",
};
const REAR: Record<Shape, string> = {
  normal: "M21 4.2C27 4.8 32 7.6 36 9.2V10.8C32 12.4 27 15.2 21 15.8Z",
  snout: "M21 4.4C27 4.8 32 7.6 36 9.2V10.8C32 12.4 27 15.2 21 15.6Z",
  deep: "M21 2.4C28 3.6 33 7.6 36.5 9.4V10.6C33 12.4 28 16.4 21 17.6Z",
  long: "M21 6C28 6.4 33 8.4 37 9.6V10.6C33 11.6 28 13.8 21 14.6Z",
  armor: "M21 3C28 4.4 33 7.8 36.5 9.4V10.6C33 12.2 28 15.6 21 17.4Z",
  shark: "M21 3.8C28 4.6 33 7.6 36.5 9.4V10.6C33 12.4 28 15.4 21 16.2Z",
  whale: "M21 3.2C28 4 33 7.6 36.5 9.4V10.6C33 12.4 28 16 21 17.2Z",
};
const BELLY: Record<Shape, [string, string]> = {
  normal: ["M4 11.2C9 14.6 15 15.6 22 15.6V12.6C15 12.9 9 12.6 4 11.2Z", "M21 12.6C27 12.4 32 11.2 36 10.5V10.8C32 12.4 27 15.2 21 15.8Z"],
  snout: ["M2 11C5 13.6 12 15.4 22 15.4V12.6C12 12.8 6 12.2 2 11Z", "M21 12.6C27 12.4 32 11.2 36 10.5V10.8C32 12.4 27 15.2 21 15.6Z"],
  deep: ["M4 11.6C8 16.6 15 17.6 22 17.4V13.4C15 13.6 9 13.2 4 11.6Z", "M21 13.4C28 13 33 11.4 36.5 10.6C33 12.4 28 16.4 21 17.6Z"],
  long: ["M1 10.8C5 12.6 12 14.2 22 14.4V12.2C12 12.2 5 11.6 1 10.8Z", "M21 12.2C28 12 33 11 37 10.4V10.6C33 11.6 28 13.8 21 14.6Z"],
  armor: ["M3 12.4C6 16.4 13 18 22 17.6V14.6C13 15 7 14.6 3 12.4Z", "M21 14.4C28 13.6 33 11.6 36.5 10.6C33 12.2 28 15.6 21 17.4Z"],
  shark: ["M1 11.2C6 14 13 15.8 22 16V13C13 13.2 6 12.6 1 11.2Z", "M21 13C28 12.6 33 11.4 36.5 10.6C33 12.4 28 15.4 21 16.2Z"],
  whale: ["M3 13C7 17 14 17.6 22 17.2V14.2C14 14.8 8 14.6 3 13Z", "M21 14.4C27 14 32 12.4 36.5 10.6C33 12.4 28 16 21 17.2Z"],
};
const TAIL = {
  normal: "M35 10 46.5 3.5 43.5 10 46.5 16.5Z", fork: "M35 10 47 2 41.5 10 47 18Z",
  crescent: "M35 10 46.5 0 42 10 46.5 20Z", shark: "M35.5 10 48 2.5 44.5 10.6 46 13.8Z",
  lobed: "M35 10 44 3.6 42.6 8.4 48 10 42.6 11.6 44 16.4Z",
};

function Marks({ look, rear }: { look: Look; rear?: boolean }) {
  const m = look.mark;
  switch (look.pattern) {
    case "bars": return <path d={rear ? "M25 5v10M29.5 6.6v6.8" : "M14 4.5v11M19 4.2v11.6"} stroke={m} strokeWidth={1.5} />;
    case "blotch": return rear
      ? <g fill={m} opacity={0.7}><ellipse cx={26} cy={8.5} rx={1.8} ry={1.2} /><ellipse cx={30} cy={11} rx={1.4} ry={1} /></g>
      : <g fill={m} opacity={0.7}><ellipse cx={15} cy={8} rx={2.2} ry={1.4} /><ellipse cx={19} cy={12} rx={1.8} ry={1.2} /></g>;
    case "waves": return <path d={rear ? "M22 6.4c1.4-1.4 2.8-1.4 4.2 0s2.8 1.4 4.2 0" : "M7 6.6c1.4-1.6 2.8-1.6 4.2 0s2.8 1.6 4.2 0 2.8-1.6 4.2 0"} stroke={m} strokeWidth={1} fill="none" />;
    case "plain": return rear ? null : <path d="M4 9C9 5 15 4.4 22 4.6V8.4C15 8.2 9 8.6 4 9Z" fill={m} opacity={0.55} />;
    case "finlets": return rear
      ? <g fill={m}><path d="M24 3.4l1.4-1.6.6 2zM27.5 4.6l1.4-1.4.5 1.8zM31 6.4l1.2-1.2.4 1.6zM24 16.6l1.4 1.6.6-2zM27.5 15.4l1.4 1.4.5-1.8zM31 13.6l1.2 1.2.4-1.6z" /></g>
      : null;
    case "plates": return rear ? null : <g fill="none" stroke={m} strokeWidth={0.7}><path d="M5 6.4 9 10.4 5 14M9 3.6 12 10.4 9 17M14 2.8v15M18 2.6v15.4" /><path d="M2.4 12.6H10" strokeWidth={1.2} /></g>;
    case "gills": return rear ? null : <path d="M10 7.6v5M12 7.4v5.4M14 7.2v5.6" stroke={m} strokeWidth={0.7} />;
    case "orca": return rear
      ? <path d="M24 4.6C26 4 29 4.6 30 5.8 27 6.2 25 6 24 4.6Z" fill="rgba(200,205,210,.7)" />
      : <ellipse cx={9.4} cy={8} rx={2.8} ry={1.1} fill={m} transform="rotate(-10 9.4 8)" />;
    case "scutes": return <g fill={m}>{(rear ? [[24, 7.6], [28, 8.2], [32, 8.8]] : [[8, 8.4], [12, 7.9], [16, 7.6], [20, 7.4]]).map(([x, y]) => <path key={x} d={`M${x} ${y}l1-1 1 1-1 1z`} />)}</g>;
    default: {
      const dots = rear ? [[25, 8], [28, 11.4], [31, 9]] : [[12, 8], [15, 11.6], [18, 7], [20.5, 12]];
      return <g fill={m}>{dots.map(([x, y]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx={1.1} ry={0.7} />)}</g>;
    }
  }
}

function Fish({ id }: { id: FishId }) {
  const look = LOOK[id], shape = look.shape ?? "normal";
  const eye = shape === "snout" ? [5, 9.6] : shape === "long" ? [4.5, 9.6] : shape === "deep" ? [7, 9] : shape === "armor" ? [6, 8.6] : shape === "shark" ? [5, 9.2] : shape === "whale" ? [6, 9.6] : [7.5, 9];
  const dorsal = shape === "deep" ? "M12 3 16-2 22-1 23 2.6Z" : shape === "long" ? "M14 6 16 4 19 4.4 20 6.2Z" : shape === "armor" ? "M14 2.8 18-1 23 2.6Z"
    : shape === "shark" ? "M14 3.8 19-5 23 3.6Z" : shape === "whale" ? "M17 3.4 20-8 24 3.2Z" : "M12 4.6 15 .6 22 1.2 23 4.6Z";
  const pelvic = shape === "deep" ? "M14 16.5 17 21 19 17.4Z" : shape === "long" ? "M16 13.8 18 16.6 20 14.4Z" : shape === "shark" || shape === "whale" ? "M12 14.6 15 20.6 18 15.2Z" : "M14 14 17 18.5 19 15Z";
  return <svg viewBox="0 0 48 20" width={48} height={20} style={{ overflow: "visible" }}>
    <g data-rear="">
      <path d={REAR[shape]} fill={look.body} />
      <path d={BELLY[shape][1]} fill={look.belly} />
      <Marks look={look} rear />
      <path d="M24 5 27 2.4 32 5.4 30 7Z" fill={look.back} />
      <g data-tail=""><path d={TAIL[look.tail ?? "normal"]} fill={look.tail === "crescent" ? look.back : look.body} /></g>
    </g>
    <path d={FRONT[shape]} fill={look.body} />
    <path d={BELLY[shape][0]} fill={look.belly} />
    <Marks look={look} />
    <path d={dorsal} fill={look.back} />
    <path d={pelvic} fill={look.fin} />
    {look.barbel && <path d={shape === "long" ? "M2 11.2v2.4M3.6 11.4v2.4" : "M5 12.4q-1 2.4.4 3.4"} stroke={look.back} strokeWidth={0.6} fill="none" />}
    {look.ring && <circle cx={eye[0]} cy={eye[1]} r={2.3} fill={look.ring} />}
    <circle cx={eye[0]} cy={eye[1]} r={1.3} fill="#1c1c1c" />
  </svg>;
}

const SHEET: Record<"sealettuce" | "nori", { fill: string; edge: string; vein: string }> = {
  sealettuce: { fill: "rgba(143,209,106,.85)", edge: "rgba(196,240,160,.9)", vein: "rgba(214,248,190,.7)" },
  nori: { fill: "rgba(46,74,44,.92)", edge: "rgba(120,156,110,.85)", vein: "rgba(150,180,140,.5)" },
};

export function CreatureArt({ species }: { species: SpeciesId }) {
  const kind = artFor(species), { w, h } = ART_SIZE[kind];
  const box = { viewBox: `0 0 ${w} ${h}`, width: w, height: h, style: { overflow: "visible" as const } };
  switch (kind) {
    case "squid": return <svg {...box}>
      <g data-arms="" fill="none" strokeLinecap="round">
        <path d="M28 8.6C33 7 38 6.6 44 5.2M28 9.2C34 8.6 39 8.6 46 8.2M28 9.8C34 10.2 39 10.6 45 11.6M28 10.4C33 11.6 37 12.8 42 14" stroke="#d99a88" strokeWidth={1.1} />
        <path d="M28 9C35 7.6 42 7 49 5.4M28 10C35 11 42 12.2 49 13.6" stroke="#cf8b78" strokeWidth={0.8} />
      </g>
      <g data-mantle="">
        <path d="M1 9C5 5.4 13 4.6 25 5.8V12.6C13 13.4 5 12.6 1 9Z" fill="#e6b3a3" />
        <path d="M1 9 7 3.6 9.5 9 7 14.4Z" fill="#d99a88" />
        <path d="M10 7.2h12M10 10.8h12" stroke="rgba(200,120,100,.35)" strokeWidth={0.8} />
      </g>
      <ellipse cx={26.5} cy={9.2} rx={2.8} ry={2.6} fill="#e0a896" />
      <circle cx={27} cy={8.6} r={1.2} fill="#1c1c1c" />
    </svg>;
    case "octopus": {
      const arms: [string, string][] = [
        ["M13 17C9 17 5 18 2 20.5", "13 17"], ["M14 18C10 20 6 23 3 28", "14 18"], ["M16 19C13 22 11 25 10 29", "16 19"], ["M18 19.5C17 23 16 26 17 29.5", "18 19.5"],
        ["M20 19.6C20 23 21 26 22 29.6", "20 19.6"], ["M22 19.5C23 23 25 26 27 29", "22 19.5"], ["M24 19C27 22 30 24 33 27", "24 19"], ["M26 18C30 19 34 21 37 24", "26 18"],
      ];
      return <svg {...box}>
        {arms.map(([d, pivot]) => <g key={d} data-sway="" data-pivot={pivot}><path d={d} stroke="#b04e3e" strokeWidth={2.6} strokeLinecap="round" fill="none" /></g>)}
        <path d="M12 14C12 6 16 1.5 21 1.5S30 6 30 14C30 17.4 26 19.4 21 19.4S12 17.4 12 14Z" fill="#c25b4a" />
        <circle cx={18} cy={7} r={1} fill="#d97a68" /><circle cx={24} cy={6} r={1.2} fill="#d97a68" />
        <circle cx={17.4} cy={13} r={1.8} fill="#f3e6d8" /><circle cx={17.6} cy={13.2} r={0.9} fill="#1c1c1c" />
        <circle cx={24.6} cy={13} r={1.8} fill="#f3e6d8" /><circle cx={24.8} cy={13.2} r={0.9} fill="#1c1c1c" />
      </svg>;
    }
    case "shrimp": return <svg {...box}>
      <path d="M4 6C1 4-1 2.6-3 2.4M4.4 5.6C2 2.6 1 1 0 0" stroke="#e08a72" strokeWidth={0.6} fill="none" />
      <g data-legs-a="" stroke="#e08a72" strokeWidth={0.7}><path d="M8 10l-1 3M11 10.4l-.6 3M14 10.6l-.2 3" /></g>
      <path d="M2 7C3 4 7 3 11 3.6V10.2C7 10.8 3 9.8 2 7Z" fill="#f0a08a" />
      <g data-tail="">
        <path d="M10.6 3.6C15 3.2 20 4.6 22.4 8 23.6 10 22 12.4 19.6 12 21 10 19.6 8.6 16.4 8.6 13 8.8 11.6 9.4 10.6 10.2Z" fill="#ec9178" />
        <path d="M19.4 11.8 23.4 13.8 25 12 22.6 10.8Z" fill="#f5b3a0" />
        <path d="M13 4.2v5M16 4.6v4.4M19 5.6v3.6" stroke="rgba(190,90,70,.4)" strokeWidth={0.6} />
      </g>
      <circle cx={4.4} cy={5.8} r={0.9} fill="#1c1c1c" />
    </svg>;
    case "flounder": return <svg {...box}>
      <g data-fringe=""><path d="M4 7C10 1.6 22 .6 33 3.6M4 8.6C10 13 22 13.6 33 11" stroke="#a08866" strokeWidth={1.8} fill="none" strokeLinecap="round" /></g>
      <path d="M2 8C6 3 16 1.6 26 3S38 6 38 8 33 12.6 24 12.8 6 12.6 2 8Z" fill="#8b7355" />
      <path d="M35.5 8 40 4.6 39.6 8 40 11.4Z" fill="#7d6649" />
      <circle cx={14} cy={6} r={1.2} fill="#a38a68" /><circle cx={20} cy={9} r={1} fill="#6f5a40" /><circle cx={26} cy={6} r={1.3} fill="#a38a68" />
      <circle cx={30} cy={9.4} r={0.9} fill="#6f5a40" /><circle cx={10} cy={9} r={0.8} fill="#a38a68" />
      <circle cx={8} cy={5.2} r={1.1} fill="#efe6d0" /><circle cx={8} cy={5.2} r={0.55} fill="#1c1c1c" />
      <circle cx={11} cy={4.4} r={1.1} fill="#efe6d0" /><circle cx={11} cy={4.4} r={0.55} fill="#1c1c1c" />
    </svg>;
    case "urchin": return <svg {...box}>
      <g data-spines="" stroke="#3e2a55" strokeWidth={0.9} strokeLinecap="round">
        {Array.from({ length: 13 }, (_, i) => { const a = (190 + i * 13.3) * Math.PI / 180; return <path key={i} d={`M11 11L${(11 + Math.cos(a) * 9).toFixed(2)} ${(11 + Math.sin(a) * 9).toFixed(2)}`} />; })}
      </g>
      <ellipse cx={11} cy={11.5} rx={6.6} ry={4.4} fill="#5b3f78" />
      <ellipse cx={9.4} cy={10} rx={2.4} ry={1.2} fill="#7a5c99" opacity={0.7} />
    </svg>;
    case "diver": return <svg {...box}>
      <g data-bubbles="">{[0, 1, 2].map((i) => <circle key={i} className="ice-bubble" cx={2} cy={8} r={1 + i * 0.3} fill="none" stroke="rgba(220,240,250,.8)" strokeWidth={0.5} style={{ animationDelay: `${i * 0.6}s` }} />)}</g>
      <g data-fins="">
        <path d="M44 9.6 58 6.4 59 9.4 46 11.6Z" fill="#f2c230" />
        <path d="M44 12.4 57 14.8 57.4 17.6 45 14.6Z" fill="#f2c230" />
      </g>
      <path d="M30 10H45M30 12.6H44" stroke="#22262c" strokeWidth={3.2} strokeLinecap="round" />
      <rect x={16} y={3.4} width={14} height={4.6} rx={2.3} fill="#f2c230" />
      <path d="M8 8C12 6 22 6 31 7.6V14.4C22 15.6 12 15.4 8 13.4Z" fill="#22262c" />
      <path d="M14 12.6 6 15.4" stroke="#22262c" strokeWidth={2.6} strokeLinecap="round" />
      <circle cx={6.4} cy={9.6} r={4} fill="#22262c" />
      <rect x={1.6} y={7.6} width={4.6} height={3} rx={1.2} fill="#7fd0ef" stroke="#111" strokeWidth={0.6} />
      <circle cx={3} cy={12.4} r={1} fill="#f2c230" />
      <path d="M4 12.4C8 12 12 9 16 6.4" stroke="#111" strokeWidth={0.7} fill="none" />
    </svg>;
    case "crab": return <svg {...box}>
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
    case "lobster": return <svg {...box}>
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
    case "jelly": return <svg {...box}>
      <g data-tentacles="" stroke="rgba(240,170,230,.75)" strokeWidth={1} fill="none" strokeLinecap="round">
        <path d="M6 13C5 18 8 21 6 26S7 32 6 35M11 14C10 19 13 23 11 28S12 33 11 35M15 14C16 19 13 23 15 28S14 33 15 35M20 13C21 18 18 21 20 26S19 32 20 35" />
      </g>
      <g data-bell="">
        <path d="M1.5 13C1.5 5.5 7 1 13 1S24.5 5.5 24.5 13C20 15 6 15 1.5 13Z" fill="rgba(231,150,216,.55)" stroke="rgba(250,200,240,.8)" strokeWidth={0.8} />
        <path d="M6 9C7 5.5 10 3.6 13 3.6" stroke="rgba(255,235,250,.8)" strokeWidth={1.2} fill="none" strokeLinecap="round" />
        <path d="M8 12C9 9.5 11 8.5 13 8.5S17 9.5 18 12" stroke="rgba(214,110,196,.6)" strokeWidth={1} fill="none" />
      </g>
    </svg>;
    case "kelp": return <svg {...box}>
      <g data-sway="" data-pivot="13 46"><path d="M12 46C10 36 4 30 5 20S9 8 6 3C10 8 12 15 11 24S14 38 13 46Z" fill="#477d36" /></g>
      <g data-sway="" data-pivot="13 46"><path d="M14 46C17 37 22 31 21 22S17 10 21 6C23 12 24 19 22 27S16 39 15 46Z" fill="#3f7330" /></g>
      <g data-sway="" data-pivot="13 46">
        <path d="M13 46C14 34 10 26 13 16S17 4 14 0C18 6 18 14 16 22S15 36 14 46Z" fill="#5d9a45" />
        <path d="M13.6 44C14 34 12.4 26 14.4 16S16 6 15 2" stroke="#8cc46a" strokeWidth={0.6} fill="none" />
      </g>
      <ellipse cx={13} cy={45.4} rx={4} ry={1.6} fill="#3b4a2c" />
    </svg>;
    case "wakame": return <svg {...box}>
      <path d="M12 34C12 26 11 18 12 6" stroke="#5a6630" strokeWidth={1.2} fill="none" />
      <g data-sway="" data-pivot="12 34"><path d="M12 30C6 28 4 24 6 20S5 14 8 10 11 6 12 6C11 12 10 18 11 24S12 28 12 30Z" fill="#6b7a3a" /></g>
      <g data-sway="" data-pivot="12 34"><path d="M12 30C18 28 20 24 18 20S19 14 16 10 13 6 12 6C13 12 14 18 13 24S12 28 12 30Z" fill="#76863f" /></g>
      <ellipse cx={12} cy={33.4} rx={3} ry={1.2} fill="#3b4a2c" />
    </svg>;
    case "dulse": return <svg {...box}>
      {(["M11 22C9 16 5 12 6 6S10 1 9 0C12 4 12 10 11 22Z", "M12 22C13 15 17 11 17 6S15 1 17 0C19 5 17 12 13 22Z", "M12 22C11 17 12 12 11 8S12 4 12 3C13 7 14 12 13 22Z"])
        .map((d, i) => <g key={d} data-sway="" data-pivot="12 22"><path d={d} fill={SPECIES[species].color} opacity={[1, 0.85, 0.7][i]} /></g>)}
      <ellipse cx={12} cy={21.6} rx={3} ry={1} fill="#4a2a2a" />
    </svg>;
    case "moss": return <svg {...box}>
      <g data-sway="" data-pivot="12 18"><path d="M12 18V10M12 12 8 8M8 8 6 4M8 8 9 4M12 10 15 6M15 6 14 2M15 6 18 3M12 14 17 11M17 11 20 8M12 15 7 12M7 12 4 10" stroke={SPECIES[species].color} strokeWidth={species === "agarweed" ? 1.3 : 2} strokeLinecap="round" fill="none" /></g>
      <g data-sway="" data-pivot="12 18"><path d="M12 16 9 13M9 13 7 9M12 13 16 9" stroke={SPECIES[species].color} opacity={0.75} strokeWidth={1.6} strokeLinecap="round" fill="none" /></g>
    </svg>;
    case "spaghetti": return <svg {...box}>
      {(["M14 4C10 14 18 22 13 32S16 44 12 50", "M15 4C19 13 12 22 17 31S13 43 18 49", "M15 4C13 16 20 26 15 36S19 46 16 50", "M14 4C17 15 9 25 13 35S10 45 13 49"])
        .map((d, i) => <g key={d} data-sway="" data-pivot="14.5 4"><path d={d} stroke={SPECIES.seaspaghetti.color} strokeWidth={i % 2 ? 1.6 : 2} strokeLinecap="round" fill="none" opacity={1 - i * 0.12} /></g>)}
      <ellipse cx={14.5} cy={4} rx={4} ry={2.4} fill="#5d5022" />
    </svg>;
    case "wrack": return <svg {...box}>
      {([["M13 30C12 22 7 18 6 10S8 3 6 0", "6 10"], ["M13 30C14 22 19 18 20 10S18 3 20 0", "20 10"]] as const).map(([d]) => <g key={d} data-sway="" data-pivot="13 30">
        <path d={d} stroke="#6d6a2c" strokeWidth={3} strokeLinecap="round" fill="none" />
      </g>)}
      {[[7.6, 16], [6, 9], [18.4, 16], [20, 9], [9, 22], [17, 22]].map(([x, y]) => <ellipse key={`${x}-${y}`} cx={x} cy={y} rx={1.6} ry={2.2} fill="#8a8236" />)}
      <ellipse cx={13} cy={29.4} rx={3} ry={1.2} fill="#3b4a2c" />
    </svg>;
    case "samphire": return <svg {...box}>
      {[[6, 24, 5, 6], [11, 24, 11, 2], [16, 24, 17, 5]].map(([x, y, tx, ty]) => <g key={x} data-sway="" data-pivot={`${x} ${y}`}>
        {Array.from({ length: 5 }, (_, k) => { const t0 = k / 5, t1 = (k + 1) / 5; return <line key={k} x1={x + (tx - x) * t0} y1={y + (ty - y) * t0} x2={x + (tx - x) * t1 - 0.2} y2={y + (ty - y) * t1 + 0.6} stroke={k % 2 ? "#7cbf5c" : "#6aa84f"} strokeWidth={3.2} strokeLinecap="round" />; })}
      </g>)}
    </svg>;
    case "grapes": return <svg {...box}>
      <path d="M2 25.2H22" stroke="#3f7a3a" strokeWidth={1.6} strokeLinecap="round" />
      {([[6, 5, 9], [12, 12, 4], [18, 19, 10]] as const).map(([x, tipX, tipY]) => <g key={x} data-sway="" data-pivot={`${x} 25`}>
        <path d={`M${x} 25L${tipX} ${tipY}`} stroke="#3f7a3a" strokeWidth={1} />
        {Array.from({ length: 6 }, (_, i) => { const k = (i + 1) / 7, bx = x + (tipX - x) * k, by = 25 + (tipY - 25) * k; return <g key={i}>
          <circle cx={bx - 1.4} cy={by} r={1.6} fill="#69c35f" /><circle cx={bx + 1.4} cy={by - 0.8} r={1.6} fill="#5fb85a" />
          <circle cx={bx - 1.8} cy={by - 0.5} r={0.5} fill="#c9f2b8" />
        </g>; })}
      </g>)}
    </svg>;
    case "sheet": {
      const c = SHEET[species === "nori" ? "nori" : "sealettuce"];
      return <svg {...box}>
        <g data-sheet="">
          <path d="M2 10C4 4 9 2 14 4S22 1 27 4 31 10 29 13 22 17 16 15 7 17 4 15 1 13 2 10Z" fill={c.fill} stroke={c.edge} strokeWidth={0.6} />
          <path d="M5 10C10 8 15 9 20 8S26 7 28 9M8 13C12 11 17 12 22 11" stroke={c.vein} strokeWidth={0.6} fill="none" />
        </g>
      </svg>;
    }
    case "trilobite": return <svg {...box}>
      <g data-legs-a="" stroke="#5c4f3e" strokeWidth={0.6}><path d="M6 10l-1 2M9 10.4l-.6 1.8M12 10.6v1.6M15 10.6l.4 1.6M18 10.4l.8 1.6M21 10l1 1.6" /></g>
      <path d="M1 7C1 3 5 1.4 9 1.6H19C23 2 25 4.6 25 7S23 11 19 11.2H9C5 11.4 1 10 1 7Z" fill="#7a6a55" />
      <path d="M8.6 2V11M11 1.8V11.2M15.8 1.8V11.2M18.2 2V11.2M20.6 2.6V10.8" stroke="#5c4f3e" strokeWidth={0.6} />
      <path d="M13.4 1.8V11.2" stroke="#6b5b48" strokeWidth={2.4} opacity={0.6} />
      <ellipse cx={5} cy={4.6} rx={1.2} ry={0.8} fill="#2a2420" />
    </svg>;
    case "horseshoe": return <svg {...box}>
      <g data-tail=""><path d="M24 9 33.5 11.5" stroke="#4f4230" strokeWidth={1.4} strokeLinecap="round" /></g>
      <path d="M1 12C1 5 7 1.2 14 1.2S26 5 26 12Z" fill="#6b5a3e" />
      <path d="M5 12C6 7 10 4.6 14 4.6S22 7 23 12M18 12C18.6 9 20.6 7.6 23 7.4" stroke="#4f4230" strokeWidth={0.7} fill="none" />
      <circle cx={8} cy={6.4} r={0.7} fill="#2a2420" />
    </svg>;
    case "ammonite": return <svg {...box}>
      <g data-arms="" stroke="#c98d6e" strokeWidth={1} strokeLinecap="round" fill="none"><path d="M6 15C3 15 1 14 0 12M6 16C3 17 1 18 0 19.6M6 17C4 19 3 21 2.6 23" /></g>
      <circle cx={17} cy={13} r={11.5} fill="#c9a77a" />
      {Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2; return <path key={i} d={`M${(17 + Math.cos(a) * 8.6).toFixed(2)} ${(13 + Math.sin(a) * 8.6).toFixed(2)}L${(17 + Math.cos(a) * 11.4).toFixed(2)} ${(13 + Math.sin(a) * 11.4).toFixed(2)}`} stroke="#a5835a" strokeWidth={0.7} />; })}
      <circle cx={17} cy={13} r={8.6} fill="none" stroke="#a5835a" strokeWidth={0.8} />
      <circle cx={17} cy={13} r={5.6} fill="none" stroke="#a5835a" strokeWidth={0.8} />
      <circle cx={17} cy={13} r={2.6} fill="none" stroke="#a5835a" strokeWidth={0.8} />
      <path d="M5.6 13C5.6 10 7 7.6 9 6.4V19.6C7 18.4 5.6 16 5.6 13Z" fill="#b8956a" />
      <circle cx={7.4} cy={11.6} r={0.9} fill="#2a2420" />
    </svg>;
    case "anomalocaris": return <svg {...box}>
      {Array.from({ length: 7 }, (_, i) => { const x = 12 + i * 4.6; return <g key={i}>
        <g data-sway="" data-pivot={`${x} 11`}><path d={`M${x - 2} 11Q${x} 16.4 ${x + 3} 11.4Z`} fill="#c98a72" /></g>
        <g data-sway="" data-pivot={`${x} 7`}><path d={`M${x - 2} 7Q${x} 1.6 ${x + 3} 6.6Z`} fill="#c98a72" /></g>
      </g>; })}
      <path d="M8 9C9 5.4 14 5 24 5.2S40 6.4 44 9 38 13 24 12.8 9 12.6 8 9Z" fill="#b0705a" />
      <path d="M12 5.6V12.4M16.6 5.4V12.6M21.2 5.3V12.7M25.8 5.3V12.7M30.4 5.5V12.5M35 5.9V12.1M39.6 6.6V11.4" stroke="#8f5847" strokeWidth={0.5} />
      <path d="M43 9 49 5.4 48 9 49 12.6Z" fill="#c98a72" />
      <ellipse cx={8} cy={9} rx={3.6} ry={3} fill="#a5634f" />
      <circle cx={7} cy={6.6} r={1.1} fill="#2a2420" />
      <g data-claws=""><path d="M5 10.4C2 11 1 13 2 15S5 16.6 6 15M5.6 11C3.4 12.4 3.4 14 4.6 14.8" stroke="#8f5847" strokeWidth={1.3} fill="none" strokeLinecap="round" /></g>
    </svg>;
    case "plesiosaur": return <svg {...box}>
      <g data-sway="" data-pivot="38 18"><path d="M38 18C34 24 28 28 22 29C28 25 32 21 36 17Z" fill="#4d6e69" /></g>
      <g data-sway="" data-pivot="56 18"><path d="M56 18C54 24 50 28 45 29C50 25 53 21 55 17Z" fill="#4d6e69" /></g>
      <path d="M32 13C24 10 16 7 8 7.4L7 10C15 10 23 13 30 17Z" fill="#5b7f7a" />
      <path d="M30 15C32 9 42 7 54 8S72 12 74 15 66 21 54 21.6 32 20 30 15Z" fill="#5b7f7a" />
      <path d="M32 16C36 19.4 46 21 56 20.8S70 18 72 16C66 18 56 19 46 18.6S36 17.4 32 16Z" fill="#9fbdb5" />
      <path d="M72 14 80 15 72 17Z" fill="#5b7f7a" />
      <ellipse cx={6} cy={8.6} rx={5} ry={2.6} fill="#5b7f7a" />
      <circle cx={4} cy={7.8} r={0.8} fill="#1c1c1c" /><path d="M1.4 9.4H5" stroke="#2c3f3c" strokeWidth={0.5} />
      <g data-sway="" data-pivot="40 17"><path d="M40 17C37 23 31 27 25 28.4C31 24 35 20 38 16Z" fill="#6b918b" /></g>
      <g data-sway="" data-pivot="58 17"><path d="M58 17C56 23 52 27 47 28.4C52 24 55 20 57 16Z" fill="#6b918b" /></g>
    </svg>;
    default: return <Fish id={species as FishId} />;
  }
}

/** The catch as it comes up out of a hole in the header, hanging from the hook at (0, 0). */
export function MiniCatch({ species }: { species: SpeciesId }) {
  const color = SPECIES[species].color;
  switch (artFor(species)) {
    case "crab": return <g>
      <path d="M-3 4-6 7M3 4 6 7M-3 5.5-5.5 9M3 5.5 5.5 9" stroke="#9e3522" strokeWidth={0.8} />
      <ellipse cx={0} cy={4} rx={4} ry={2.8} fill="#cf4b2f" />
      <circle cx={-4.4} cy={1.2} r={1.4} fill="#d9573a" /><circle cx={4.4} cy={1.2} r={1.4} fill="#d9573a" />
    </g>;
    case "lobster": return <g>
      <circle cx={-3} cy={0.4} r={1.5} fill="#c2412f" /><circle cx={3} cy={0.4} r={1.5} fill="#c2412f" />
      <rect x={-2} y={1} width={4} height={6} rx={2} fill="#b23a2a" />
      <rect x={-1.6} y={6.5} width={3.2} height={5} rx={1} fill="#a8352a" />
      <path d="M0 11 3 14.2H-3Z" fill="#c2412f" />
    </g>;
    case "squid": return <g>
      <path d="M0 0C1.8 2 1.8 7 0 9-1.8 7-1.8 2 0 0Z" fill={color} />
      <path d="M0 9-1.6 14M0 9 0 14.6M0 9 1.6 14" stroke="#d99a88" strokeWidth={0.7} />
    </g>;
    case "octopus": return <g>
      <path d="M-2 4-4 10M-1 4.4-1.6 11M1 4.4 1.6 11M2 4 4 10" stroke="#b04e3e" strokeWidth={1.2} strokeLinecap="round" />
      <circle cx={0} cy={2.6} r={3} fill={color} />
    </g>;
    case "shrimp": return <path d="M-2 0C2 1 3 5 1 8S-3 9-2 6" stroke={color} strokeWidth={2} fill="none" strokeLinecap="round" />;
    case "flounder": return <ellipse cx={0} cy={5} rx={3.4} ry={5} fill={color} />;
    case "urchin": return <g>
      <path d="M0 3.6-4 .4M0 3.6 4 .4M0 3.6-4.6 4M0 3.6 4.6 4M0 3.6-3 7.4M0 3.6 3 7.4M0 3.6 0-.8" stroke="#3e2a55" strokeWidth={0.7} />
      <circle cx={0} cy={3.6} r={2.8} fill={color} />
    </g>;
    case "kelp": case "wakame": case "dulse": case "wrack": return <path d="M0 0C2 4-1 8 1 13S-1 18 0 20C-2 16-3 12-1 8S-2 3 0 0Z" fill={color} />;
    case "spaghetti": return <path d="M0 0C2 5-2 9 1 14S-1 19 1 22M0 0C-2 5 1 10-1 15" stroke={color} strokeWidth={1.4} fill="none" />;
    case "samphire": return <path d="M0 0V10M0 4-2.6 8M0 4 2.6 8" stroke={color} strokeWidth={2.2} strokeLinecap="round" />;
    case "moss": return <path d="M0 0V8M0 3-3 6M0 3 3 6M0 6-2.4 10M0 6 2.4 10" stroke={color} strokeWidth={1.4} strokeLinecap="round" />;
    case "sheet": return <path d="M0 0C3 2 5 6 3 10S-3 12-4 8-2 2 0 0Z" fill={color} />;
    case "grapes": return <g>
      <path d="M0 0V11" stroke="#3f7a3a" strokeWidth={0.8} />
      {[2, 4.2, 6.4, 8.6, 10.8].map((y) => <g key={y}><circle cx={-1.2} cy={y} r={1.3} fill="#69c35f" /><circle cx={1.2} cy={y - 0.6} r={1.3} fill="#5fb85a" /></g>)}
    </g>;
    default: {
      const big = species === "tuna" || species === "sturgeon" ? 1.35 : 1;
      return <g transform={`scale(${big})`}>
        <path d="M0 0C2.6 1.5 2.6 7 0 9.6-2.6 7-2.6 1.5 0 0ZM0 9 2.8 13.2 0 12-2.8 13.2Z" fill={color} />
        <path d="M-1.8 3.5h3.6M-2 6h4" stroke="rgba(40,50,30,.45)" strokeWidth={0.8} />
      </g>;
    }
  }
}
