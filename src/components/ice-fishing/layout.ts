import type { CSSProperties } from "react";

/**
 * The camp is one 560×96 drawing pinned to the bottom-right of the header.
 * The water band below shares its right anchor (--rig-right), so a line that
 * leaves a hole carries straight on down into the water. Things built on the
 * ice sit to the left of the camp, under the page title.
 */
export const CAMP_W = 560;
/** Fish never swim further left than the shack. */
export const SHACK_X = 38;
/** Width of the fish zone beyond the right gutter: from the shack to the camp's right edge. */
export const ZONE_W = CAMP_W - SHACK_X;
export const TIP_Y = 54;
/** Holes left to right; `depth` is where the lure hangs, as a fraction of the open lake. */
export const HOLES = [
  { x: 298, depth: 0.3 },
  { x: 360, depth: 0.58 },
  { x: 422, depth: 0.42 },
  { x: 484, depth: 0.72 },
] as const;
/** Up to four buckets on the ice, back row first. */
export const BUCKETS = [
  { x: 238, y: 0 }, { x: 254, y: 0 }, { x: 246, y: -7 }, { x: 262, y: -7 },
] as const;
export const ANGLER_COLORS = ["#d2552c", "#d9a531", "#b8382f", "#3b7dd8"];
/** Camp x → x inside the water band's fish zone (which starts under the shack). */
export const zoneX = (campX: number) => campX - SHACK_X;
export const RIG: CSSProperties = { ["--rig-right" as string]: "max(24px, 3%)" };
/** Folded lake height (a strip of shallows) and open lake height. */
export const SHALLOW_H = 86;
export const DEEP_H = 300;
