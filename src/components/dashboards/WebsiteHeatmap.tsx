"use client";

import { useEffect, useRef, useState } from "react";
import { heatPixels } from "@/lib/metrics/heat-density";
import { MousePointerClick, RefreshCw } from "lucide-react";
import type { HeatResult } from "@/lib/metrics/website-heatmap";

const sections={home:"Home",programs:"Programs",film:"Film",engage:"ENGAGE",pathways:"Pathways"};
const select="rounded-md border border-line bg-card-solid px-2 py-1.5 text-sm text-fg";
const day=(time:number)=>new Date(time).toISOString().slice(0,10);

export function WebsiteHeatmap(){
  const [section,setSection]=useState("home");
  const [device,setDevice]=useState("desktop");
  const [days,setDays]=useState("7");
  const [nonce,refresh]=useState(0);
  const url="/api/admin/website-heatmap?"+new URLSearchParams({section,device,days});
  return <section className="space-y-3 rounded-lg border border-line bg-card p-4 sm:p-5" aria-label="Website click heatmap">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="inline-flex items-center gap-2 text-base font-semibold text-fg"><MousePointerClick size={18}/> Website click heatmap</h2>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Website section" value={section} onChange={e=>setSection(e.target.value)} className={select}>
          {Object.entries(sections).map(([key,title])=><option key={key} value={key}>{title}</option>)}
        </select>
        <select aria-label="Device" value={device} onChange={e=>setDevice(e.target.value)} className={select}>
          <option value="desktop">Desktop</option><option value="mobile">Mobile</option>
        </select>
        <select aria-label="Date range" value={days} onChange={e=>setDays(e.target.value)} className={select}>
          {[1,7,14,30].map(n=><option key={n} value={n}>{n===1?"Today":"Last "+n+" days"}</option>)}
        </select>
        <button type="button" className={select} title="Refresh heatmap" aria-label="Refresh heatmap" onClick={()=>refresh(n=>n+1)}><RefreshCw size={18}/></button>
      </div>
    </header>
    <Density key={url+":"+nonce} url={url} mobile={device==="mobile"} days={Number(days)}/>
  </section>;
}

function Density({url,mobile,days}:{url:string;mobile:boolean;days:number}){
  const [data,setData]=useState<HeatResult>({state:"loading"});
  const [checked,setChecked]=useState(0);
  const [broken,setBroken]=useState(false);
  const [visible,setVisible]=useState(true);
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const el=canvas.current;
    if(!el || data.state!=="ready")return;
    const {width,height,pixels}=heatPixels(data.cells,mobile?8:16);
    el.width=width;
    el.height=height;
    el.getContext("2d")?.putImageData(new ImageData(pixels,width,height),0,0);
  },[data,mobile]);
  useEffect(()=>{
    let closed=false;
    const controller=new AbortController();
    async function load(){
      if(document.hidden)return;
      try{
        const r=await fetch(url,{cache:"no-store",signal:AbortSignal.any([controller.signal,AbortSignal.timeout(12000)])});
        if(!r.ok)throw Error();
        const result=await r.json();
        if(!closed){setData(result);setChecked(Date.now())}
      }catch{if(!closed)setData({state:"error"})}
    }
    void load();
    const timer=setInterval(load,60000);
    document.addEventListener("visibilitychange",load);
    return ()=>{closed=true;controller.abort();clearInterval(timer);document.removeEventListener("visibilitychange",load)};
  },[url]);
  if(data.state!=="ready")return <p role="status" className="text-sm text-fg-muted">{{
    off:"Collection is off. No visitor clicks are being recorded.",
    loading:"Checking website activity…",
    insufficient:"Not enough data. At least 10 clicks are required for this layout and period.",
    error:"Website data unavailable. Check staff access or service health."
  }[data.state]}</p>;
  const peak=Math.max(...data.cells);
  return <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(14rem,1fr)]">
    <figure className={mobile?"mx-auto w-full max-w-xs":"min-w-0"}>
      {broken?<p role="alert">Snapshot unavailable.</p>:<div className="relative overflow-hidden rounded-md">
        {/* Protected same-origin snapshot must not pass through an image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="block h-auto w-full" src={url+"&image=1"} alt="BioHubNet website section" onError={()=>setBroken(true)}/>
        <canvas aria-hidden="true" hidden={!visible} ref={canvas} className="pointer-events-none absolute inset-0 h-full w-full"/>
        <div className="absolute inset-0 grid" style={{gridTemplateColumns:"repeat("+(mobile?8:16)+",1fr)",gridTemplateRows:"repeat("+(mobile?20:12)+",1fr)"}}>
          {data.cells.map((count,i)=><span key={i} title={"Cell "+(i+1)+": "+count+" clicks"}>
            <span className="sr-only">Cell {i+1}: {count} clicks</span></span>)}
        </div>
      </div>}
      <figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <label className="inline-flex items-center gap-2"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/>Density overlay</label>
        <span>Relative density · Peak {peak} clicks per cell</span>
      </figcaption>
    </figure>
    <div className="space-y-3 text-sm">
      <p>{day(checked-(days-1)*86400000)} to {day(checked)} UTC</p>
      <p><strong className="text-2xl tabular-nums">{data.total.toLocaleString()}</strong> clicks, not unique visitors</p>
      <p role="status">{data.stale?"Stale · ":""}Last click: {new Date(data.last).toISOString().slice(0,16).replace("T"," ")} UTC</p>
      <h3 className="font-semibold">Top targets</h3>
      <ol className="space-y-2">{data.targets.map(t=><li className="flex justify-between gap-3" key={t.label}><span>{t.label}</span><strong className="tabular-nums">{t.count.toLocaleString()}</strong></li>)}</ol>
    </div>
  </div>;
}
