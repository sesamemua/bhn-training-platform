import type { PrismaClient } from "@prisma/client";
import labels from "./website-snapshots/labels.json";
import { z } from "zod";

export const layoutSchema=z.object({
  section:z.enum(["home","programs","film","engage","pathways"]),device:z.enum(["desktop","mobile"])
});
const clickSchema=layoutSchema.extend({
  v:z.literal(1),cell:z.number().int().nonnegative(),target:z.number().int().nonnegative()
}).strict();
type Click=z.infer<typeof clickSchema>;
export function layoutOf({section,device}:z.infer<typeof layoutSchema>){
  const key=`${section}-${device}` as const;
  return {key,labels:labels[key],size:device==="desktop"?192:160};
}

export async function readClick(req:Request){
  const length=req.headers.get("content-length");
  if(!req.body || (length!==null && (!/^\d+$/.test(length)||Number(length)>256)))return null;
  const reader=req.body.getReader();
  const bytes=new Uint8Array(256);
  let offset=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    if(offset+value.length>256){void reader.cancel().catch(()=>{});return null}
    bytes.set(value,offset);
    offset+=value.length;
  }
  const text=new TextDecoder("utf-8",{fatal:true}).decode(bytes.subarray(0,offset));
  // Exactly five flat fields; reject duplicate keys even if JSON.parse overwrites one.
  if(text.split(":").length!==6)return null;
  const parsed=clickSchema.safeParse(JSON.parse(text));
  if(!parsed.success)return null;
  const {size,labels}=layoutOf(parsed.data);
  return parsed.data.cell<size && parsed.data.target<labels.length?parsed.data:null;
}

type Db=Pick<PrismaClient,"$queryRaw">;
export async function countClick(db:Db,click:Click){
  const {key,size,labels}=layoutOf(click);
  const cell=click.cell+1,target=click.target+1;
  const rows=await db.$queryRaw<{ok:boolean}[]>`
    WITH clock AS (SELECT (now() AT TIME ZONE 'UTC')::date AS today, floor(extract(epoch from now())/60)::bigint AS tick),
    wrote AS (
      INSERT INTO "WebsiteHeatDay" AS d (day,layout,cells,targets,total,minute,burst)
      SELECT today,${key},ARRAY(SELECT (n=${cell})::int FROM generate_series(1,${size}::int) n),
        ARRAY(SELECT (n=${target})::int FROM generate_series(1,${labels.length}::int) n),1,tick,1
      FROM clock JOIN "WebsiteHeatMaintenance" ON cleaned=today
      ON CONFLICT (day,layout) DO UPDATE SET
        cells[${cell}::int]=d.cells[${cell}::int]+1,targets[${target}::int]=d.targets[${target}::int]+1,
        total=d.total+1,minute=excluded.minute,burst=CASE WHEN excluded.minute=d.minute THEN d.burst+1 ELSE 1 END
      WHERE d.total<50000 AND (d.minute<>excluded.minute OR d.burst<300)
      RETURNING 1
    ) SELECT EXISTS(SELECT FROM wrote) AS ok FROM clock JOIN "WebsiteHeatMaintenance" ON cleaned=today`;
  return !rows.length?503:rows[0].ok?204:429;
}

export async function summary(db:Db,layout:ReturnType<typeof layoutOf>,days:number,now=Date.now()){
  const rows=await db.$queryRaw<{total:number;cells:number[];targets:number[];minute:bigint|null;current:boolean}[]>`
    WITH clock AS (SELECT (now() AT TIME ZONE 'UTC')::date AS today)
    SELECT d.total,d.cells,d.targets,d.minute,EXISTS(SELECT FROM "WebsiteHeatMaintenance" WHERE cleaned=today) AS current
    FROM clock LEFT JOIN "WebsiteHeatDay" d ON layout=${layout.key} AND day BETWEEN today-(${days}::int-1) AND today`;
  if(!rows[0]?.current)throw Error("Retention unavailable");
  const total=rows.reduce((sum,r)=>sum+(r.total??0),0);
  if(total<10)return {state:"insufficient"} as const;
  const sum=(field:"cells"|"targets",size:number)=>Array.from({length:size},(_,i)=>rows.reduce((s,r)=>s+r[field][i],0));
  const cells=sum("cells",layout.size), counts=sum("targets",layout.labels.length);
  if([cells,counts].some(a=>a.reduce((a,b)=>a+b,0)!==total))throw Error("Aggregate mismatch");
  const last=Math.max(...rows.map(r=>Number(r.minute)))*60000;
  const targets=layout.labels.map((label,i)=>({label,count:counts[i]})).filter(t=>t.count).sort((a,b)=>b.count-a.count);
  return {state:"ready",total,cells,targets,last,stale:now-last>=86400000} as const;
}
export type HeatResult=Awaited<ReturnType<typeof summary>>|{state:"off"|"error"|"loading"};
