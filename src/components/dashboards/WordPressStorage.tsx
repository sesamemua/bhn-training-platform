"use client";

import {HardDrive} from "lucide-react";
import {useEffect,useState} from "react";
import {assessStorage,GiB,type Sample} from "@/lib/metrics/wp-storage";

type Check={sample:Sample|null;failed:boolean;checked:number};
const space=(value:number|null)=>value==null?"Unavailable":(value/GiB).toFixed(1)+" GiB";
const date=(ms:number)=>new Date(ms).toLocaleString("en-CA",{dateStyle:"medium",timeStyle:"short"});
export function WordPressStorage(){
  const [check,setCheck]=useState<Check|null>(null);
  const [now,setNow]=useState(0);
  useEffect(()=>{
    let closed=false, pending=false;
    const abort=new AbortController();
    async function refresh(){
      if(document.hidden||pending)return;
      pending=true;
      try{
        const response=await fetch("/api/admin/wp-storage",{cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(12000)])});
        if(!response.ok)throw Error();
        const result=await response.json();
        if(!closed){setNow(Date.now());setCheck(result)}
      }catch{if(!closed)setCheck({sample:null,failed:true,checked:Date.now()})}
      finally{pending=false}
    }
    const visible=()=>{if(!document.hidden){setNow(Date.now());void refresh()}};
    visible();
    const tick=setInterval(()=>setNow(Date.now()),15000);
    const poll=setInterval(refresh,300000);
    document.addEventListener("visibilitychange",visible);
    return ()=>{closed=true;abort.abort();clearInterval(tick);clearInterval(poll);document.removeEventListener("visibilitychange",visible)};
  },[]);
  const s=check?.sample;
  const info=s&&assessStorage(s,now);
  const level=check?.failed?"Check failed":info?.level??"Checking…";
  const tone=info?.level==="Critical"||check?.failed?"text-red-700 dark:text-red-300":info?.stale||level==="Warning"?"text-amber-800 dark:text-amber-300":level==="Healthy"?"text-emerald-700 dark:text-emerald-300":"text-fg";
  return <section className="min-w-0 space-y-2 rounded-lg border border-line bg-card p-4 text-sm text-fg" aria-label="WordPress storage">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="inline-flex items-center gap-2 text-base font-semibold"><HardDrive size={18}/> WordPress storage</h2>
      <strong role="status" className={tone}>{level}{info?.stale&&level!=="Stale"?" · Stale":""}</strong>
    </header>
    {check?.failed&&<p>{s?"Last known reading only.":"No reading available. Check the website monitor connection."}</p>}
    {s&&info&&<div className="space-y-1">
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2"><strong className="text-xl">{space(s.availableBytes)} free</strong><span>{info.used}% used · {space(s.totalBytes)} total</span></div>
        <div role="meter" aria-label="Disk usage" aria-valuenow={info.used} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-line">
          <div style={{width:info.used+"%"}} className={"h-full "+(check.failed||info.stale?"bg-gray-500":info.level==="Critical"?"bg-red-600":info.level==="Warning"?"bg-amber-500":"bg-emerald-600")}/>
        </div>
        <p className={tone}>{info.fit===null?"Backup capacity unknown":"Approx. "+info.fit+" more backups at the latest size"}</p>
      </div>
      <details><summary className="cursor-pointer text-xs font-semibold">Backup details · {s.archiveCount??"Unknown"} archives</summary>
      <p>{info.reasons.join(" · ")} · Inodes {info.inodes}% used</p>
      <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 tabular-nums">
        {([["BackWPup",space(s.backwpupBytes)],["Rollback copies",space(s.rollbackBytes)],["Other backups",space(s.otherBackupBytes)],["Archives",s.archiveCount??"Unavailable"],["Latest archive",space(s.newestArchiveBytes)]] as const).map(([label,value])=>
          <div key={label} className="contents"><dt>{label}</dt><dd className="text-right">{value}</dd></div>)}
      </dl></details>
    </div>}
    {check&&<p className="text-xs">Checked {date(check.checked)}{s?" · Sampled "+date(s.sampledAt*1000):""}{s?.newestArchiveAt?" · Last archive "+date(s.newestArchiveAt*1000):""}</p>}
  </section>;
}
