"use client";

import {useState,useEffect} from "react";
import {Server,GraduationCap} from "lucide-react";
import type {Systems} from "@/lib/metrics/system-health";
import {GiB} from "@/lib/metrics/wp-storage";

const size=(n:number)=>n<GiB?Math.round(n/1024**2)+" MiB":(n/GiB).toFixed(1)+" GiB";
const date=(ms:number)=>new Date(ms).toLocaleString("en-CA",{dateStyle:"medium",timeStyle:"short"});

export function SystemHealth(){
  const [data,setData]=useState<Systems|null>(null);
  const [failed,setFailed]=useState(false);
  const [now,setNow]=useState(0);
  useEffect(()=>{
    const abort=new AbortController();
    let pending=false;
    async function refresh(){
      setNow(Date.now());
      if(pending||document.hidden)return;
      pending=true;
      try{
        const res=await fetch("/api/admin/wp-storage?view=systems",{cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(12000)])});
        if(!res.ok)throw Error();
        const next=await res.json();
        if(!abort.signal.aborted){setData(next);setFailed(false)}
      }catch{if(!abort.signal.aborted)setFailed(true)}
      finally{pending=false}
    }
    void refresh();
    const tick=setInterval(()=>setNow(Date.now()),15000);
    const poll=setInterval(refresh,300000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{abort.abort();clearInterval(tick);clearInterval(poll);document.removeEventListener("visibilitychange",refresh)};
  },[]);
  const s=data?.server,db=data?.database,t=data?.training;
  const problem=failed?"Check failed":!data?"Checking…":now-data.checked>900000?"Stale":null;
  const level=problem??(!s||!db?"Check incomplete":
    s.percent>=90||s.free<6*GiB||s.available<s.total*.05?"Critical":
    s.percent>=80||s.free<12*GiB||s.available<s.total*.1||s.load>s.cores?"Warning":"Healthy");
  const good="text-emerald-700 dark:text-emerald-300";
  const caution="text-amber-800 dark:text-amber-300";
  const stamp=data&&<span className="text-xs">Checked {date(data.checked)}</span>;
  return <>
    <section aria-label="Portal health" className="min-w-0 space-y-2 rounded-lg border border-line bg-card p-4 text-sm text-fg">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-2 text-base font-semibold"><Server size={18}/> Portal</h2>
        <strong role="status" className={level==="Healthy"?good:level==="Critical"?"text-red-700 dark:text-red-300":caution}>{level}</strong>
      </header>
      {s?<><div className="flex flex-wrap items-baseline justify-between gap-2"><strong className="text-xl">{size(s.free)} free</strong><span>{s.percent}% used · {size(s.disk)} total</span></div>
        <div role="meter" aria-label="Portal disk usage" aria-valuenow={s.percent} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-line">
          <div style={{width:s.percent+"%"}} className={"h-full "+(problem?"bg-gray-500":s.percent>=90?"bg-red-600":s.percent>=80?"bg-amber-500":"bg-emerald-600")}/>
        </div>
        <p>{s.percent>=80||s.free<12*GiB?"Disk space is running low. ":""}{s.available<s.total*.1?"Low memory. ":""}{s.load>s.cores?"High server load. ":""}{size(s.available)} of {size(s.total)} memory available</p>
        <details><summary className="cursor-pointer text-xs font-semibold">{db?"PostgreSQL "+db.version+" · "+size(db.bytes):"Database unavailable"} · Server details</summary>
          <p>{s.cores} CPUs · 1-minute load {s.load.toFixed(2)} · Server up {Math.floor(s.uptime/3600)} hours</p>
        </details></>:data&&<p>Server reading unavailable</p>}
      {stamp}
    </section>
    <section aria-label="Training platform staging" className="min-w-0 space-y-1 rounded-lg border border-line bg-card px-4 py-3 text-sm text-fg lg:col-span-2">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="inline-flex items-center gap-2 font-semibold"><GraduationCap size={18}/><a className="hover:underline" href="https://staging.biohubnet.ca/" rel="noreferrer" target="_blank">Training Platform · Staging</a></h2>
        <strong role="status" className={!problem&&t?good:caution}>{problem??(t?"Sign-in page reachable":"Could not verify sign-in page")}</strong>
        {stamp}
      </header>
      {t&&<p>{t.changed?"Last change seen "+date(t.changed)+". "+(t.added.length?"Now visible: "+t.added.join(", ")+". ":"")+(t.removed.length?"No longer visible: "+t.removed.join(", ")+".":""):"No changes observed yet. Visible options: "+(t.visible.join(", ")||"none recognized")+"."}</p>}
    </section>
  </>;
}
