"use client";

import { useState, useSyncExternalStore } from "react";
import {
  SHACKS, SPECIES, SPECIES_IDS, TRIP_SECONDS, UPGRADES, catchCount, isPlant, money, priceAt, priceChange, priceHistory, upgradeCost,
  type UpgradeKind,
} from "@/lib/ice-fishing/game";
import { buy, useGame, useNow } from "./store";
import styles from "./ice-fishing.module.css";

/** Market, gear and team cards in the open water left of the fish. Folding is remembered per browser. */
const FOLD_KEY = "bhn-icefish-panels";
const foldListeners = new Set<() => void>();
const readFolded = () => { try { return localStorage.getItem(FOLD_KEY) === "folded"; } catch { return false; } };
function setFolded(folded: boolean) {
  try { if (folded) localStorage.setItem(FOLD_KEY, "folded"); else localStorage.removeItem(FOLD_KEY); } catch { /* storage blocked: fold for this visit only */ }
  foldListeners.forEach((l) => l());
}

function Spark({ values }: { values: number[] }) {
  const lo = Math.min(...values), hi = Math.max(...values), span = hi - lo || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 40},${11 - ((v - lo) / span) * 10}`).join(" ");
  return <svg className={styles.spark} viewBox="0 0 40 12" aria-hidden="true"><polyline points={points} /></svg>;
}

type Aisle = "seafood" | "veg";
function Market({ now }: { now: number }) {
  const g = useGame();
  const [picked, setPicked] = useState<Aisle | null>(null);
  // Plants-only players land on the sea-vegetable aisle.
  const aisle: Aisle = picked ?? (g.player?.plantsOnly ? "veg" : "seafood");
  const at = now || Date.now();
  const rows = SPECIES_IDS.filter((id) => isPlant(id) === (aisle === "veg"))
    .map((id) => ({ id, price: priceAt(id, at), change: priceChange(id, at), history: priceHistory(id, at, 40) }));
  const mover = rows.filter((r) => r.id !== "jellyfish").sort((a, b) => Math.abs(b.change) - Math.abs(a.change))[0];
  const headline = Math.abs(mover.change) >= 0.03
    ? <><b>{SPECIES[mover.id].name}</b> {mover.change > 0 ? "up" : "down"} {Math.round(Math.abs(mover.change) * 100)}% in 30 min</>
    : <>Prices steady</>;
  return <section className={styles.card} aria-label="Seafood market">
    <p className={styles.status}>Market · {headline} · simulated, same for everyone</p>
    <div className={styles.tabs} role="tablist" aria-label="Market aisle">
      {([["seafood", "Seafood"], ["veg", "Sea vegetables"]] as const).map(([id, label]) =>
        <button key={id} type="button" role="tab" aria-selected={aisle === id} className={`${styles.btn} ${aisle === id ? styles.on : ""}`} onClick={() => setPicked(id)}>{label}</button>)}
    </div>
    <table className={styles.market}>
      <tbody>{rows.map((r) => <tr key={r.id}>
        <th scope="row"><i style={{ background: SPECIES[r.id].color }} />{SPECIES[r.id].name}</th>
        <td><Spark values={r.history} /></td>
        <td>{money(r.price)}</td>
        <td className={r.id === "jellyfish" ? styles.flat : r.change >= 0 ? styles.up : styles.down}>
          {r.id === "jellyfish" ? "sting" : `${r.change >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(r.change * 100))}%`}
        </td>
      </tr>)}</tbody>
    </table>
  </section>;
}

function Gear({ now }: { now: number }) {
  const g = useGame(), p = g.player;
  if (!p) return <section className={styles.card} aria-label="Your gear"><p className={styles.status}>Your gear · {g.status === "error" ? g.note ?? "Couldn't load your record." : "Loading your record…"}</p></section>;
  const away = p.tripUntil !== null && now > 0 && p.tripUntil > now;
  const rows: { kind: UpgradeKind; label: string; detail: string; verb: string }[] = [
    { kind: "holes", label: `Holes · ${p.holes} of ${UPGRADES.holes.max}`, detail: "More lines in the water", verb: "Drill" },
    { kind: "snowmobile", label: `Snowmobile · level ${p.snowmobile}`, detail: `${TRIP_SECONDS[p.snowmobile - 1]} s round trip to market`, verb: "Upgrade" },
    { kind: "shack", label: `Shack · ${SHACKS[p.shack - 1].name}`, detail: SHACKS[p.shack - 1].hook ? `+${Math.round(SHACKS[p.shack - 1].hook * 100)}% bites, more rare catches` : "Upgrade for more bites", verb: "Upgrade" },
  ];
  return <section className={styles.card} aria-label="Your gear">
    <p className={styles.status}>Your gear · bucket {p.bucket.length}/10 · {away ? `snowmobile back in ${Math.ceil((p.tripUntil! - now) / 1000)} s` : "snowmobile parked"}</p>
    <div className={styles.gear}>
      {rows.map((r) => {
        const cost = upgradeCost(p, r.kind);
        const short = cost !== null && p.balance < cost;
        return <div key={r.kind} className={styles.gearRow}>
          <span>{r.label}<small>{r.detail}</small></span>
          <button type="button" className={styles.btn} disabled={cost === null || short} onClick={() => void buy(r.kind)}>
            {cost === null ? "Top level" : short ? `Need ${money(cost - p.balance)}` : `${r.verb} · ${money(cost)}`}
          </button>
        </div>;
      })}
    </div>
    {catchCount(p.caught) < 3 && <p className={styles.hint}>{p.plantsOnly ? "Click a line next to a sea vegetable to snag it." : "Click a line when something swims close to jig the lure."}</p>}
  </section>;
}

function Team() {
  const g = useGame();
  const mine = g.player;
  return <section className={styles.card} aria-label="Team leaderboard">
    <p className={styles.status}>Team · ranked by money earned{g.rank ? <> · you&apos;re <b>#{g.rank}</b></> : null}</p>
    {g.board.length ? <ol className={styles.team}>
      {g.board.map((r, i) => <li key={`${r.name}-${i}`} className={r.you ? styles.me : undefined}>
        <span className={styles.rank}>{i + 1}</span>
        <span className={styles.name}>{r.you ? "You" : r.name}</span>
        <span className={styles.flat}>{r.catches} caught</span>
        <span>{money(r.earned)}</span>
      </li>)}
    </ol> : <p className={styles.flat}>No catches yet — be the first.</p>}
    {mine && mine.bestHaul > 0 && <p className={styles.flat}>Your best haul: {money(mine.bestHaul)} · {mine.deliveries} {mine.deliveries === 1 ? "delivery" : "deliveries"}</p>}
  </section>;
}

export function Panels() {
  const now = useNow();
  const folded = useSyncExternalStore((l) => { foldListeners.add(l); return () => foldListeners.delete(l); }, readFolded, () => false);
  if (folded) return <div className={styles.panels}>
    <button type="button" className={styles.btn} onClick={() => setFolded(false)}>Show market, gear and team</button>
  </div>;
  return <div className={styles.panels}>
    <Market now={now} />
    <Gear now={now} />
    <Team />
    <button type="button" className={`${styles.btn} ${styles.fold}`} onClick={() => setFolded(true)} aria-label="Hide the market, gear and team cards">Hide</button>
  </div>;
}
