import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { PrismaClient } from "@prisma/client";
import { readClick,layoutOf } from "../../src/lib/metrics/website-heatmap";

const origin="https://biohubnet.ca";
const base="https://portal.biohubnet.ca/api/public/website-heatmap";
const click={v:1,section:"home",device:"desktop",cell:191,target:7};
function request(data:unknown=click,headers:Record<string,string>={}){
  return new Request(base,{method:"POST",body:typeof data==="string"?data:JSON.stringify(data),headers:{origin,"content-type":"text/plain;charset=UTF-8",...headers}});
}
function routes(prisma:object,active=true){
  const env={BHN_HEATMAP_ENABLED:"0"};
  const user={id:"fictional",role:"admin",realRole:"admin",actingAs:""};
  function load(kind:string){
    const js=ts.transpileModule(readFileSync("src/app/api/"+kind+"/website-heatmap/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
    const require=createRequire(import.meta.url);
    const mocks:Record<string,unknown>={
      "@/lib/auth":{requireRole:async()=>({user})},
      "@/lib/prisma":{prisma:new Proxy(prisma,{get:(obj,key)=>key==="user"?{findUnique:async()=>({role:"admin",isActive:active})}:Reflect.get(obj,key)})}
    };
    const out={} as Record<string,(req:Request)=>Promise<Response>>;
    new Function("require","exports","process",js)((id:string)=>mocks[id]??require(id),out,{env,cwd:process.cwd});
    return out;
  }
  const {POST}=load("public"),{GET}=load("admin");
  return {env,POST,user,get:(suffix="")=>GET(new Request(base.replace("public","admin")+"?section=home&device=desktop&days=7"+suffix))};
}
test("origin, consent switch, schema, caps and staff boundaries",async()=>{
  const {env,POST,get,user}=routes({});
  assert.equal((await POST(request())).status,404);
  assert.equal((await (await get()).json()).state,"off");
  env.BHN_HEATMAP_ENABLED="1";
  const forbidden:Record<string,string>[]=[{origin:origin+".invalid"},{cookie:"x"},{authorization:"x"},{referer:origin}];
  for(const headers of forbidden){
    const reply=await POST(request(click,headers));
    assert.equal(reply.status,403);
    if(headers.origin)assert.equal(reply.headers.get("access-control-allow-origin"),null);
  }
  assert.equal((await POST(request(click,{"content-type":"application/json"}))).status,415);
  for(const patch of [{url:"x"},{v:2},{cell:192},{cell:-1},{cell:2.5},{target:8},{target:"1"},{device:"mobile",cell:160},{section:"unknown"}])
    assert.equal((await POST(request({...click,...patch}))).status,400);
  assert.equal((await POST(request(" ".repeat(257)))).status,400);
  assert.equal((await POST(request(JSON.stringify(click).replace("{",'{"v":1,')))).status,400);
  assert.equal((await POST(request())).status,503);
  assert.equal((await get()).status,503);
  assert.equal((await get("&days=7")).status,400);
  for(const role of ["trainee","instructor","employer",""]){
    user.role=role;
    assert.equal((await get("&image=1")).status,403);
  }
  user.role="admin"; user.actingAs="admin";
  assert.equal((await get()).status,403);
  assert.equal((await routes({},false).get()).status,403);
  for(const section of ["home","programs","film","engage","pathways"] as const){
    for(const device of ["mobile","desktop"] as const){
      const {labels,size}=layoutOf({section,device});
      assert.ok(await readClick(request({v:1,section,device,cell:size-1,target:labels.length-1})));
    }
  }
});

// Only an explicitly created private fixture socket, never DATABASE_URL.
const socket=process.env.HEAT_TEST_SOCKET;
test("isolated PostgreSQL: aggregate, threshold, protected image, expiry and caps",{skip:!socket},async()=>{
  assert.match(socket!,/^\/tmp\/bhn-heat\.[a-zA-Z0-9]{8}$/);
  const db=new PrismaClient({datasourceUrl:"postgresql://heat_test@localhost:56312/postgres?host="+socket});
  try{
    const {env,POST,get}=routes(db);
    env.BHN_HEATMAP_ENABLED="1";
    assert.equal((await POST(request())).status,503);
    const expire=async()=>{
      for(const s of readFileSync("scripts/website-heatmap-retention.sql","utf8").split(";").slice(1,3))await db.$executeRawUnsafe(s);
    };
    await expire();
    const batch=await Promise.all(Array.from({length:9},()=>POST(request())));
    for(const res of batch){
      assert.equal(res.status,204);
      assert.equal(res.headers.get("access-control-allow-origin"),origin);
      assert.equal(res.headers.get("set-cookie"),null);
    }
    assert.deepEqual(await (await get()).json(),{state:"insufficient"});
    assert.equal((await get("&image=1")).status,404);
    assert.equal((await POST(request({...click,cell:0,target:0}))).status,204);
    const reply=await get();
    assert.match(reply.headers.get("cache-control")!,/no-store/);
    const result=await reply.json();
    assert.equal(result.total,10);
    assert.equal(result.cells[191],9);
    assert.equal(result.cells[0],1);
    assert.equal(result.targets[0].label,"Video control");
    assert.equal((await get("&image=1")).headers.get("content-type"),"image/jpeg");
    await db.$executeRawUnsafe('UPDATE "WebsiteHeatDay" SET burst=300');
    assert.equal((await POST(request())).status,429);
    await db.$executeRawUnsafe('UPDATE "WebsiteHeatDay" SET day=day-30');
    await expire();
    assert.deepEqual(await db.$queryRawUnsafe('SELECT * FROM "WebsiteHeatDay"'),[]);
  }finally{await db.$disconnect()}
});
