import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {createRequire} from "node:module";
import ts from "typescript";
import {storageSample,assessStorage,GiB} from "../../src/lib/metrics/wp-storage";
import {readStorage} from "../../src/lib/metrics/wp-storage-source";

const now=1700000000000;
const sample={v:1 as const,sampledAt:now/1000,totalBytes:63160975360,usedBytes:41494409216,availableBytes:18993737728,
  totalInodes:100,freeInodes:75,backwpupBytes:25233690624,rollbackBytes:null,otherBackupBytes:null,archiveCount:5,
  newestArchiveBytes:5288526848,newestArchiveAt:null};

test("df-compatible storage, early warning, inode and freshness thresholds",()=>{
  const info=assessStorage(sample,now);
  assert.deepEqual([info.used,info.fit,info.level],[69,3,"Warning"]);
  const normal={...sample,newestArchiveBytes:null,usedBytes:0,totalBytes:200*GiB};
  const state=(patch:Partial<typeof normal>)=>assessStorage({...normal,...patch},now).level;
  assert.equal(state({}),"Healthy");
  assert.equal(state({freeInodes:15}),"Warning");
  assert.equal(state({freeInodes:5}),"Critical");
  assert.equal(state({usedBytes:80*GiB,availableBytes:20*GiB}),"Warning");
  assert.equal(state({usedBytes:135*GiB,availableBytes:15*GiB}),"Critical");
  assert.equal(state({availableBytes:12*GiB-1}),"Warning");
  assert.equal(state({availableBytes:6*GiB-1}),"Critical");
  assert.equal(state({sampledAt:now/1000-901}),"Stale");
  assert.equal(storageSample.safeParse({...sample,extra:true}).success,false);
  assert.equal(storageSample.safeParse({...sample,availableBytes:-1}).success,false);
});
test("server signature, no credentials in results, single refresh across callers, stale fallback",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"wp-monitor-test-"));
  const key="ab".repeat(32);
  const entry=dir+"/bhn-storage-v1.cache";
  try{
    await assert.rejects(readStorage(dir));
    await writeFile(dir+"/bhn-storage-v1.key",key+"\n",{mode:0o600});
    const mock=t.mock.method(globalThis,"fetch",async(url:string,init:RequestInit)=>{
      assert.equal(url,"https://biohubnet.ca/bhn-ops-storage.php");
      const headers=new Headers(init.headers);
      const time=headers.get("X-BHN-Time");
      assert.equal(headers.get("X-BHN-Signature"),createHmac("sha256",key).update("bhn-storage-v1:"+time).digest("hex"));
      assert.equal(init.redirect,"error");
      assert.equal(init.cache,"no-store");
      return Response.json(sample);
    });
    const values=await Promise.all([readStorage(dir),readStorage(dir),readStorage(dir)]);
    assert.equal(mock.mock.callCount(),1);
    assert.ok(values.every(r=>!r.failed && r.sample?.archiveCount===5));
    assert.ok(!(await readFile(entry,"utf8")).includes(key));
    await writeFile(entry,JSON.stringify({...values[0],checked:Date.now()-310000}));
    mock.mock.mockImplementation(async()=>new Response(null,{status:403}));
    assert.equal((await readStorage(dir)).failed,true);
    assert.equal((await readStorage(dir)).sample?.archiveCount,5);
    assert.equal(mock.mock.callCount(),2);
  }finally{await rm(dir,{recursive:true,force:true})}
});
test("a lock abandoned by a prior worker cannot block fresh reads after restart",async t=>{
  const dir=await mkdtemp(join(tmpdir(),"wp-restart-test-"));
  try{
    await writeFile(dir+"/bhn-storage-v1.key","cd".repeat(32),{mode:0o600});
    await writeFile(dir+"/bhn-storage-v1.cache.lock","",{mode:0o600});
    const mock=t.mock.method(globalThis,"fetch",async()=>Response.json(sample));
    const results=await Promise.all([readStorage(dir),readStorage(dir),readStorage(dir)]);
    assert.ok(results.every(r=>!r.failed && r.sample?.sampledAt===sample.sampledAt));
    assert.equal(mock.mock.callCount(),1);
    assert.deepEqual(await readStorage(dir),results[0]);
    assert.equal(mock.mock.callCount(),1);
  }finally{await rm(dir,{recursive:true,force:true})}
});
test("route refuses anonymous, instructor, inactive and impersonated sessions before reading metrics",async()=>{
  const code=ts.transpileModule(await readFile("src/app/api/admin/wp-storage/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const require=createRequire(import.meta.url);
  let reads=0,active=true;
  const user={role:"admin",realRole:"admin",id:"",actingAs:""};
  const mocks:Record<string,unknown>={
    "@/lib/auth":{requireRole:async()=>({user})},
    "@/lib/prisma":{prisma:{user:{findUnique:async()=>({role:user.role,isActive:active})}}},
    "@/lib/metrics/wp-storage-source":{readStorage:async()=>{reads++;return {sample}}}
  };
  const api={} as {GET():Promise<Response>};
  new Function("require","exports",code)((id:string)=>mocks[id]??require(id),api);
  assert.equal((await api.GET()).status,403);
  user.id="staff";
  user.actingAs="admin";
  assert.equal((await api.GET()).status,403);
  user.actingAs="";
  user.realRole=user.role="instructor";
  assert.equal((await api.GET()).status,403);
  active=false;user.realRole=user.role="admin";
  assert.equal((await api.GET()).status,403);
  assert.equal(reads,0);
  active=true;
  assert.equal((await api.GET()).status,200);
  user.realRole=user.role="superadmin";
  assert.equal((await api.GET()).headers.get("cache-control"),"private, no-store");
  assert.equal(reads,2);
});
