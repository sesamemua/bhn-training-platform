"use client";

import { useState, type ReactNode } from "react";
import {
  DECOR, DECOR_IDS, FUEL_PACKS, INGREDIENTS, INGREDIENT_IDS, LURE_BATCH, LURE_PACKS, MARKET_IDS, PRESET_LURES, SHACKS, SPECIES, TRIP_SECONDS, UPGRADES, UPGRADE_KINDS,
  capacity, catchCount, decorCost, fuelPrice, isPlant, lureEffects, lureName, money, priceAt, priceChange, recipeKey, upgradeCost,
  type IngredientId, type Player, type PresetLure, type UpgradeKind,
} from "@/lib/ice-fishing/game";
import { build, buy, buySupply, craft, equip, useGame, useNow } from "./store";
import styles from "./ice-fishing.module.css";

/**
 * Everything to spend BHN credit on, plus the market and the team board, in
 * one card under the ice. Shown from the "Shop & market" button in the
 * header panel; hidden until asked for.
 */
type Tab = "shop" | "gear" | "build" | "lab" | "market" | "team";
const TABS: [Tab, string][] = [["shop", "Shop"], ["gear", "Gear"], ["build", "Build"], ["lab", "Lure lab"], ["market", "Market"], ["team", "Team"]];

const fxText = (fx: { fish: number; bottom: number; squid: number }) =>
  ([["fish", fx.fish], ["bottom dwellers", fx.bottom], ["squid", fx.squid]] as const).filter(([, v]) => v).map(([k, v]) => `${v > 0 ? "+" : ""}${v}% ${k}`).join(", ") || "no bonus";

/** A buy button that says why it can't be pressed. */
function Buy({ p, cost, label, onBuy }: { p: Player; cost: number | null; label: string; onBuy: () => void }) {
  if (cost === null) return <button type="button" className={styles.btn} disabled>Top level</button>;
  const short = p.balance < cost;
  return <button type="button" className={styles.btn} disabled={short} onClick={onBuy}>{short ? `Need ${money(cost - p.balance)}` : `${label} · ${money(cost)}`}</button>;
}
const Row = ({ title, detail, children }: { title: ReactNode; detail?: ReactNode; children?: ReactNode }) =>
  <div className={styles.gearRow}><span>{title}{detail && <small>{detail}</small>}</span>{children && <div className={styles.seg}>{children}</div>}</div>;

function Shop({ p, now }: { p: Player; now: number }) {
  const fuel = fuelPrice(now || Date.now());
  return <div className={styles.gear}>
    <Row title={`Plain jigs · ${p.lures}`} detail="A lost one costs $1 once the box is empty">
      {Object.entries(LURE_PACKS).map(([qty, cost]) => <Buy key={qty} p={p} cost={cost} label={`${qty}`} onBuy={() => void buySupply("lures", Number(qty))} />)}
    </Row>
    <Row title={`Fuel · ${p.fuel} cans`} detail={`${money(fuel)} a can today · one per trip`}>
      {FUEL_PACKS.map((qty) => <Buy key={qty} p={p} cost={qty * fuel} label={`${qty}`} onBuy={() => void buySupply("fuel", qty)} />)}
    </Row>
    {(Object.keys(PRESET_LURES) as PresetLure[]).map((id) => <Row key={id} title={`${PRESET_LURES[id].name} · ${p.tackle[id] ?? 0}`} detail={fxText(lureEffects(id))}>
      <Buy p={p} cost={PRESET_LURES[id].price} label={`${LURE_BATCH}`} onBuy={() => void buySupply(id, LURE_BATCH)} />
    </Row>)}
  </div>;
}

const GEAR: Record<UpgradeKind, (p: Player) => [string, string, string]> = {
  holes: (p) => [`Holes · ${p.holes} of ${UPGRADES.holes.max}`, "More lines in the water", "Drill"],
  snowmobile: (p) => [`Snowmobile · level ${p.snowmobile}`, `${TRIP_SECONDS[p.snowmobile - 1]} s round trip to market`, "Faster"],
  trailer: (p) => [["No trailer", "Small trailer", "Big trailer"][p.trailer], `${[1, 2, 4][p.trailer]} bucket${p.trailer ? "s" : ""} per trip`, p.trailer ? "Bigger" : "Buy"],
  buckets: (p) => [`Buckets · ${p.buckets}`, `Hold ${capacity(p)} catches`, "Add"],
  shack: (p) => [`Shack · ${SHACKS[p.shack - 1].name}`, SHACKS[p.shack - 1].hook ? `+${Math.round(SHACKS[p.shack - 1].hook * 100)}% bites, more rare catches` : "Upgrade for more bites", "Upgrade"],
  hooks: (p) => [p.hooks > 1 ? "Double hook" : "Single hook", p.hooks > 1 ? "Two catches on one line" : "A second hook can land two at once", "Fit"],
};
const Gear = ({ p }: { p: Player }) => <div className={styles.gear}>
  {UPGRADE_KINDS.map((k) => { const [title, detail, verb] = GEAR[k](p); return <Row key={k} title={title} detail={detail}><Buy p={p} cost={upgradeCost(p, k)} label={verb} onBuy={() => void buy(k)} /></Row>; })}
</div>;

const Build = ({ p }: { p: Player }) => <div className={styles.gear}>
  {DECOR_IDS.map((id) => {
    const level = p.decor[id] ?? 0, next = DECOR[id].levels[level];
    return <Row key={id} title={DECOR[id].name} detail={level ? `Built: ${DECOR[id].levels[level - 1].name}` : "Not built yet"}>
      {next ? <Buy p={p} cost={decorCost(p, id)} label={next.name} onBuy={() => void build(id)} /> : <button type="button" className={styles.btn} disabled>As grand as it gets</button>}
    </Row>;
  })}
</div>;

function Lab({ p }: { p: Player }) {
  const [picked, setPicked] = useState<IngredientId[]>([]);
  const toggle = (id: IngredientId) => setPicked((s) => (s.includes(id) ? s.filter((x) => x !== id) : s.length < 3 ? [...s, id] : s));
  const fx = picked.length >= 2 ? lureEffects(recipeKey(picked)) : null;
  const missing = picked.filter((id) => (p.pantry[id] ?? 0) < 1);
  const stacks = Object.entries(p.tackle);
  return <div className={styles.gear}>
    <div className={styles.pantry}>
      {INGREDIENT_IDS.map((id) => {
        const have = p.pantry[id] ?? 0, on = picked.includes(id);
        return <div key={id} className={styles.ingredient} title={INGREDIENTS[id].note}>
          <button type="button" className={`${styles.btn} ${on ? styles.on : ""}`} aria-pressed={on} onClick={() => toggle(id)}>{INGREDIENTS[id].name} · {have}</button>
          <button type="button" className={styles.btn} disabled={p.balance < INGREDIENTS[id].price} onClick={() => void buySupply(id, 1)} aria-label={`Buy one ${INGREDIENTS[id].name}`}>+{money(INGREDIENTS[id].price)}</button>
        </div>;
      })}
    </div>
    <Row title={fx ? fxText(fx) : "Pick two or three ingredients"} detail={fx?.combos.length ? `Combo: ${fx.combos.join(", ")}` : fx ? "Try other pairs to find a combo" : "Each adds bite chance; some pairs work better together"}>
      <button type="button" className={styles.btn} disabled={!fx || missing.length > 0} onClick={() => { void craft(picked); setPicked([]); }}>
        {!fx ? `Make ${LURE_BATCH} lures` : missing.length ? `Buy ${INGREDIENTS[missing[0]].name.toLowerCase()} first` : `Make ${LURE_BATCH} lures`}
      </button>
    </Row>
    <div className={styles.tackle}>
      {[[null, p.lures] as const, ...stacks].map(([key, n]) => <button key={key ?? "plain"} type="button" className={`${styles.btn} ${p.equipped === key ? styles.on : ""}`} aria-pressed={p.equipped === key}
        onClick={() => void equip(key)} title={key ? fxText(lureEffects(key)) : "No bonus"}>{lureName(key)} · {n}</button>)}
    </div>
  </div>;
}

function Market({ now }: { now: number }) {
  const at = now || Date.now();
  const chip = (id: (typeof MARKET_IDS)[number]) => {
    const change = priceChange(id, at);
    return <span key={id} className={styles.chip}><i style={{ background: SPECIES[id].color }} />{SPECIES[id].name}<b>{money(priceAt(id, at))}</b>
      <em className={change >= 0 ? styles.up : styles.down}>{change >= 0 ? "▲" : "▼"}{Math.abs(Math.round(change * 100))}%</em></span>;
  };
  return <div className={styles.gear}>
    <div className={styles.chips}>
      <span className={styles.chip}><i style={{ background: "#c9a227" }} />Fuel<b>{money(fuelPrice(at))}</b><em className={styles.flat}>a can</em></span>
      {MARKET_IDS.filter((id) => !isPlant(id)).map(chip)}
      <span className={styles.chip}><i style={{ background: SPECIES.jellyfish.color }} />Jellyfish<b>−$1.00</b><em className={styles.flat}>sting</em></span>
    </div>
    <small className={styles.flat}>Sea vegetables</small>
    <div className={styles.chips}>{MARKET_IDS.filter(isPlant).map(chip)}</div>
  </div>;
}

function Team({ p }: { p: Player }) {
  const g = useGame();
  return <div className={styles.gear}>
    {g.board.length ? <ol className={styles.team}>
      {g.board.map((r, i) => <li key={`${r.name}-${i}`} className={r.you ? styles.me : undefined}>
        <span className={styles.rank}>{i + 1}</span><span className={styles.name}>{r.you ? "You" : r.name}</span>
        <span className={styles.flat}>{r.catches} caught</span><span>{money(r.earned)}</span>
      </li>)}
    </ol> : <p className={styles.flat}>No catches yet — be the first.</p>}
    <small className={styles.flat}>
      Your record: {catchCount(p.caught)} caught · best haul {money(p.bestHaul)} · {p.deliveries} {p.deliveries === 1 ? "trip" : "trips"}{p.busts ? ` · busted ${p.busts}×` : ""}
    </small>
    <small className={styles.flat}>
      Ancient sightings: {Object.keys(p.sightings).length ? Object.entries(p.sightings).map(([id, n]) => `${SPECIES[id as keyof typeof SPECIES].name}${n && n > 1 ? ` ×${n}` : ""}`).join(", ") : "none yet — one swims by about one lake in five"}
    </small>
  </div>;
}

export function Panels() {
  const g = useGame(), now = useNow(), p = g.player;
  const [tab, setTab] = useState<Tab>("shop");
  if (!p) return <div className={styles.panels}><section className={styles.panel}><p className={styles.status}>{g.status === "error" ? g.note ?? "Couldn't load your record." : "Loading your record…"}</p></section></div>;
  const away = p.tripUntil !== null && now > 0 && p.tripUntil > now;
  const status: Record<Tab, ReactNode> = {
    shop: <>Shop · <b>{money(p.balance)}</b> to spend</>,
    gear: <>Gear · buckets {p.bucket.length}/{capacity(p)} · {away ? `snowmobile back in ${Math.ceil((p.tripUntil! - now) / 1000)} s` : "snowmobile parked"}</>,
    build: <>Build on the ice · just for fun, it shows on the lake</>,
    lab: <>Lure lab · on the line: <b>{lureName(p.equipped)}</b> ({fxText(lureEffects(p.equipped))})</>,
    market: <>Market · prices move every minute · simulated, same for everyone</>,
    team: <>Team · ranked by money earned{g.rank ? <> · you&apos;re <b>#{g.rank}</b></> : null}</>,
  };
  return <div className={styles.panels}>
    <section className={styles.panel} aria-label="Shop, market and team">
      <p className={styles.status}>{status[tab]}</p>
      <div className={styles.tabs} role="tablist" aria-label="Shop sections">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={`${styles.btn} ${tab === id ? styles.on : ""}`} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      <div className={styles.panelBody}>
        {tab === "shop" ? <Shop p={p} now={now} /> : tab === "gear" ? <Gear p={p} /> : tab === "build" ? <Build p={p} /> : tab === "lab" ? <Lab p={p} /> : tab === "market" ? <Market now={now} /> : <Team p={p} />}
      </div>
    </section>
  </div>;
}
