import { createHmac,randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open,readFile,rename,writeFile } from "node:fs/promises";
import { storageSample,type Sample } from "./wp-storage";

type Cached={checked:number;sample:Sample|null;failed:boolean};
const ttl=300000;
const directory="/srv/portal/shared";
async function getMetrics(key:string){
  if(!/^[a-f0-9]{64}$/.test(key))throw Error("Not configured");
  const time=String(Math.floor(Date.now()/1000));
  const signature=createHmac("sha256",key).update("bhn-storage-v1:"+time,"ascii").digest("hex");
  const response=await fetch("https://biohubnet.ca/bhn-ops-storage.php",{
    headers:{"X-BHN-Time":time,"X-BHN-Signature":signature},cache:"no-store",redirect:"error",
    credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(6000)
  });
  if(!response.ok||!response.body||!response.headers.get("content-type")?.startsWith("application/json"))throw Error("Unavailable");
  const reader=response.body.getReader();
  let payload="";
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    if(value.length+payload.length>4096){void reader.cancel().catch(()=>{});throw Error("Oversize")}
    payload+=Buffer.from(value).toString("latin1");
  }
  const sample=storageSample.parse(JSON.parse(payload));
  if(sample.sampledAt>Date.now()/1000+60)throw Error("Invalid time");
  return sample;
}

// Share work within a worker, never a persistent lock across restarts.
const inFlight=new Map<string,Promise<Cached>>();
export function readStorage(dir=directory):Promise<Cached>{
  const pending=inFlight.get(dir);
  if(pending)return pending;
  const reading=readOrRefresh(dir).finally(()=>{inFlight.delete(dir)});
  inFlight.set(dir,reading);
  return reading;
}

async function readOrRefresh(dir:string):Promise<Cached>{
  const keyFile=await open(dir+"/bhn-storage-v1.key",constants.O_RDONLY|constants.O_NOFOLLOW);
  let key:string;
  try{
    const stat=await keyFile.stat();
    if(!stat.isFile()||stat.uid!==process.getuid?.()||(stat.mode&0o777)!==0o600||stat.size>65)throw Error("Invalid configuration");
    key=(await keyFile.readFile("utf8")).replace(/\n$/,"");
  }finally{await keyFile.close()}
  const file=dir+"/bhn-storage-v1.cache";
  async function cached():Promise<Cached|null>{
    try{
      const entry=JSON.parse(await readFile(file,"utf8"));
      if(!Number.isSafeInteger(entry.checked)||entry.checked>Date.now()||typeof entry.failed!=="boolean")return null;
      return {checked:entry.checked,failed:entry.failed,sample:entry.sample===null?null:storageSample.parse(entry.sample)};
    }catch{return null}
  }
  const current=await cached();
  if(current && Date.now()-current.checked<ttl)return current;
  const sample=await getMetrics(key).catch(()=>null);
  // A different rollout slot may have refreshed while this GET was in progress.
  const latest=await cached();
  if(latest && !latest.failed && Date.now()-latest.checked<ttl &&
     (latest.sample?.sampledAt??0)>=(sample?.sampledAt??0))return latest;
  const result={checked:Date.now(),sample:sample??latest?.sample??current?.sample??null,failed:!sample};
  const temp=file+"."+randomUUID();
  await writeFile(temp,JSON.stringify(result),{mode:0o600,flag:"wx"});
  await rename(temp,file);
  return result;
}
