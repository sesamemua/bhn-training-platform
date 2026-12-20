import {readFile,writeFile,statfs,rename} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {availableParallelism,loadavg,uptime} from "node:os";
import type {PrismaClient} from "@prisma/client";
import {z} from "zod";

const actions=["Create an account","Forgot your password","Continue with Auth0","Sign in"] as const;
const features=z.array(z.enum(actions)).max(actions.length);
const record=z.object({
  visible:features, added:features, removed:features, changed:z.number().nullable()
});
type Progress=z.infer<typeof record>;

export function progress(html:string,previous:Progress|null,now:number):Progress{
  const text=html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ");
  if(!text.includes("BioHubNet")||!text.includes("Training Platform"))throw Error("Unrecognized page");
  const visible=actions.filter(action=>text.includes(action));
  const added=previous?visible.filter(a=>!previous.visible.includes(a)):[];
  const removed=previous?previous.visible.filter(a=>!visible.includes(a)):[];
  if(previous&&!added.length&&!removed.length)return previous;
  return {visible,added,removed,changed:previous?now:null};
}

async function staging(){
  const file="/srv/portal/shared/training-entry-v1.json";
  const previous=await readFile(file,"utf8").then(v=>record.parse(JSON.parse(v))).catch(()=>null);
  const response=await fetch("https://staging.biohubnet.ca/",{
    cache:"no-store",redirect:"error",signal:AbortSignal.timeout(4000)
  });
  if(!response.ok||!response.headers.get("content-type")?.includes("text/html")||!response.body)throw Error();
  const reader=response.body.getReader();
  let html="";
  const decoder=new TextDecoder();
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      html+=decoder.decode(value,{stream:true});
      if(html.length>512000)throw Error();
    }
  }finally{await reader.cancel()}
  const next=progress(html,previous,Date.now());
  if(next!==previous){
    const temp=file+"."+randomUUID();
    await writeFile(temp,JSON.stringify(next),{flag:"wx",mode:0o600});
    await rename(temp,file);
  }
  return next;
}

async function host(){
  const [fs,memory]=await Promise.all([statfs("/srv/portal"),readFile("/proc/meminfo","utf8")]);
  const total=Number(memory.match(/^MemTotal:\s+(\d+)/m)?.[1])*1024;
  const available=Number(memory.match(/^MemAvailable:\s+(\d+)/m)?.[1])*1024;
  if(!total||!Number.isFinite(available)||!fs.blocks)throw Error();
  const used=fs.blocks-fs.bfree;
  return {disk:fs.blocks*fs.bsize,free:fs.bavail*fs.bsize,percent:Math.ceil(100*used/(used+fs.bavail)),
    total,available,cores:availableParallelism(),load:loadavg()[0],uptime:uptime()};
}

async function sample(db:PrismaClient){
  const [server,training,database]=await Promise.all([
    host().catch(()=>null),staging().catch(()=>null),
    db.$queryRaw<{version:string;bytes:number}[]>`SELECT split_part(current_setting('server_version'),' ',1) AS version,
      pg_database_size(current_database())::float8 AS bytes`.then(rows=>rows[0]??null).catch(()=>null)
  ]);
  return {server,training,database,checked:Date.now()};
}
export type Systems=Awaited<ReturnType<typeof sample>>;
let cached:Systems|undefined;
let pending:Promise<Systems>|undefined;
export function readSystems(db:PrismaClient){
  if(cached&&Date.now()-cached.checked<300000)return Promise.resolve(cached);
  return pending??=sample(db).then(value=>cached=value).finally(()=>{pending=undefined});
}
