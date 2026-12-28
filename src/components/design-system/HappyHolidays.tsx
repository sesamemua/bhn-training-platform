import type { CSSProperties } from "react";
import styles from "./happy-holidays.module.css";

/** One line: under the greeting, then winding up into a small evergreen. */
const LINE =
  "M4 128 H352 C392 128 456 134 462 122 C466 112 372 116 366 104 C362 95 450 100 452 89 C453 80 378 84 377 73 C376 65 440 69 440 59 C440 51 390 54 390 44 C390 37 428 40 427 31 C426 25 410 26 409 14";
/** Lights on the line, bottom to top: x, y, colour, and when the line reaches it (seconds). */
const LIGHTS = [
  [430, 128.6, "#ffd27a", 1.2], [396, 112.6, "#ff8f7d", 1.4], [366, 104, "#8fd0ff", 1.5], [420, 98, "#ffd27a", 1.7],
  [452, 89, "#9fe3b4", 1.8], [404, 81.4, "#ff8f7d", 1.95], [377, 73, "#ffd27a", 2.05], [420, 65.6, "#8fd0ff", 2.2],
  [440, 59, "#ff8f7d", 2.3], [390, 44, "#9fe3b4", 2.45], [427, 31, "#ffd27a", 2.6],
] as const;

/** Seasonal greeting for a page header. Sits inside WinterSnowfall, so Pause snow pauses it too. */
export function HappyHolidays() {
  return (
    <div className={styles.greeting} role="img" aria-label="Happy Holidays">
      <span className={styles.words} aria-hidden="true">Happy Holidays</span>
      <svg viewBox="0 0 480 140" fill="none" aria-hidden="true">
        <path className={styles.line} d={LINE} pathLength={1} />
        {LIGHTS.map(([x, y, colour, at]) => (
          <g key={`${x}-${y}`} className={styles.light} style={{ color: colour, "--at": `${at}s` } as CSSProperties}>
            <circle cx={x} cy={y} r={8} opacity={0.22} />
            <circle cx={x} cy={y} r={3} />
          </g>
        ))}
        <path className={styles.star} d="M409 1l2.2 7.8L419 11l-7.8 2.2L409 21l-2.2-7.8L399 11l7.8-2.2z" />
      </svg>
    </div>
  );
}
