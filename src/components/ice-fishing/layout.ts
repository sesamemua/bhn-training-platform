import type { CSSProperties } from "react";

/**
 * The camp is one 480×96 drawing pinned to the bottom-right of the header.
 * The water band below shares its right anchor (--rig-right), so a line that
 * leaves a hole carries straight on down into the water.
 */
export const CAMP_W = 480;
/** Fish never swim further left than the shack. */
export const SHACK_X = 38;
export const BUCKET_X = 190;
export const TIP_Y = 54;
export const HOLES = [
  { x: 236, lure: 70 },
  { x: 302, lure: 100 },
  { x: 368, lure: 84 },
  { x: 434, lure: 112 },
] as const;
export const ANGLER_COLORS = ["#d2552c", "#d9a531", "#b8382f", "#3b7dd8"];
/** Camp x → x inside the water band's fish zone (which starts under the shack). */
export const zoneX = (campX: number) => campX - SHACK_X;
export const RIG: CSSProperties = { ["--rig-right" as string]: "max(24px, 3%)" };
