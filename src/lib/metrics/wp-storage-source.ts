import { createHmac,randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { open,readFile,rename,writeFile,unlink } from "node:fs/promises";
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

// Private shared cache for all rollout workers. Only staff GETs trigger a refresh.
export async function readStorage(dir=directory):Promise<Cached>{
  const keyFile=await open(dir+"/bhn-storage-v1.key",constants.O_RDONLY|constants.O_NOFOLLOW);
  let key:string;
  try{
    const stat=await keyFile.stat();
    if(!stat.isFile()||stat.uid!==process.getuid?.()||(stat.mode&0o777)!==0o600||stat.size>65)throw Error("Invalid configuration");
    key=(await keyFile.readFile("utf8")).replace(/\n$/,"");
  }finally{await keyFile.close()}
  const file=dir+"/bhn-storage-v1.cache";
  const lock=file+".lock";
  async function cached():Promise<Cached|null>{
    try{
      const entry=JSON.parse(await readFile(file,"utf8"));
      if(!Number.isSafeInteger(entry.checked)||entry.checked>Date.now()||typeof entry.failed!=="boolean")return null;
      return {checked:entry.checked,failed:entry.failed,sample:entry.sample===null?null:storageSample.parse(entry.sample)};
    }catch{return null}
  }
  const current=await cached();
  if(current && Date.now()-current.checked<ttl)return current;
  try{await writeFile(lock,"",{flag:"wx",mode:0o600})}
  catch{
    for(let i=0;i<32;i++){
      await new Promise(resolve=>setTimeout(resolve,200));
      const latest=await cached();
      if(latest && Date.now()-latest.checked<ttl)return latest;
    }
    throw Error("Refresh unavailable");
  }
  try{
    const previous=await cached();
    if(previous && Date.now()-previous.checked<ttl)return previous;
    const sample=await getMetrics(key).catch(()=>null);
    const result={checked:Date.now(),sample:sample??previous?.sample??null,failed:!sample};
    const temp=file+"."+randomUUID();
    await writeFile(temp,JSON.stringify(result),{mode:0o600,flag:"wx"});
    await rename(temp,file);
    return result;
  }finally{await unlink(lock)}
}
