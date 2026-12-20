import { prisma } from "@/lib/prisma";
import { countClick,readClick } from "@/lib/metrics/website-heatmap";

export const runtime="nodejs";
const site="https://biohubnet.ca";
let minute=0,requests=0;

async function handle(req:Request){
  const h=req.headers;
  const allowed=h.get("origin")===site;
  const reply=(status:number)=>new Response(null,{status,headers:{
    "Cache-Control":"no-store","Vary":"Origin",
    ...(allowed?{"Access-Control-Allow-Origin":site,"Access-Control-Allow-Methods":"POST","Access-Control-Allow-Headers":"Content-Type"}:{})
  }});
  if(!allowed||["cookie","authorization","referer","content-encoding"].some(k=>h.has(k))||new URL(req.url).search)return reply(403);
  if(process.env.BHN_HEATMAP_ENABLED!=="1")return reply(404);
  if(req.method==="OPTIONS")return reply(h.get("access-control-request-method")==="POST"?204:403);
  if(req.method!=="POST")return reply(405);
  if(!/^text\/plain\s*;\s*charset=utf-8$/i.test(h.get("content-type")??""))return reply(415);
  const tick=Math.floor(Date.now()/60000);
  if(minute!==tick){minute=tick;requests=0}
  if(++requests>1800)return reply(429);
  const click=await readClick(req).catch(()=>null);
  if(!click)return reply(400);
  try{return reply(await countClick(prisma,click))}
  catch{return reply(503)}
}
export const POST=handle;
export const OPTIONS=handle;
