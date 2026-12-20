import test from "node:test";
import assert from "node:assert/strict";
import type {Prisma} from "@prisma/client";
import {comparison,metric,outcome, type Post} from "../../src/lib/social/learning";
import {ledger,saveLearning} from "../../src/lib/social/learning-store";

const actor={id:"editor",name:"Editor",team:false};
function fixture(){
  const rows:{actorId:string;targetType:string;id:string;detail:string;action:string}[]=[];
  const posts:Post[]=Array.from({length:5},(_,i)=>({id:String(i),body:"Line "+i+"\nUnchanged",status:i===4?"draft":"published",editVersion:1,
    publishedAt:i===4?null:new Date((i+1)*86400000),assetUrl:null,assetSpec:{},stream:"linkedin"}));
  const tx={
    auditLog:{
      findMany:async()=>rows.filter(r=>r.action==="social.learning.v1"),
      findFirstOrThrow:async({where}:{where:Record<string,string>})=>{
        const hit=rows.find(row=>Object.entries(where).every(([k,v])=>row[k as keyof typeof row]===v));
        if(!hit)throw Error("No access");
        return hit;
      },
      create:async({data}:{data:typeof rows[number]})=>{
        if(data.id && rows.some(r=>r.id===data.id))throw Error("Duplicate");
        const row={...data,id:data.id??"edit"+rows.length,actor:{name:"Editor"},createdAt:new Date()};
        rows.unshift(row);
        return row;
      }
    },
    socialPost:{
      findUniqueOrThrow:async({where}:{where:{id:string}})=>({...posts[Number(where.id)]}),
      findUnique:async()=>({...posts[4]}),
      updateMany:async({data}:{data:object})=>{
        Object.assign(posts[4],data,{editVersion:posts[4].editVersion+1});
        return {count:1};
      }
    }
  } as unknown as Prisma.TransactionClient;
  const read=()=>ledger(tx,actor.id);
  const save=(c:object,a=actor)=>saveLearning(tx,a,c);
  const measure=(id:number)=>({action:"measure",id:String(id),version:String(posts[id].editVersion),audience:"HQP",goal:"Clicks per impression",
    hours:"24",traffic:"Organic",reference:"Synthetic",verified:"on",impressions:"100",clicks:String(id+1),interactions:"",conversions:"",confound:""});
  async function start(){
    for(let i=0;i<4;i++)await save(measure(i));
    const {results}=await read();
    await save({action:"plan",source:results[0].stamp,id:"4",version:"1",opening:"New question?",rule:""});
    const plan=(await read()).plans[0].key;
    const step=(step:string)=>save({action:"step",plan,step});
    await step("Apply");
    return {step,results};
  }
  return {posts,rows,tx,save,read,start,measure};
}

test("published evidence → brief → tracked draft → measured version → explicit decision",async()=>{
  const {start,read,measure,posts,save}=fixture();
  const {step,results}=await start();
  assert.equal(posts[4].body,"New question?\nUnchanged");
  assert.equal(posts[4].status,"draft");
  assert.equal(posts[4].editVersion,2);
  assert.match(comparison(results[0],results).summary,/\+2.00 pp/);
  await assert.rejects(step("Keep"));
  Object.assign(posts[4],{publishedAt:new Date(6*86400000),status:"published"});
  await save(measure(4));
  await assert.rejects(save(measure(4)));
  const data=await read();
  assert.match(outcome(data.plans[0],data.results)!,/4.00% → 5.00%/);
  await step("Keep");
  assert.equal((await read()).plans[0].status,"Keep");
  assert.deepEqual((await read()).rules,[]);
});
test("withdraw preserves version history and never overwrites later changes",async()=>{
  const f=fixture();
  const {step}=await f.start();
  f.posts[4].editVersion++;
  await assert.rejects(step("Withdraw"));
  const second=fixture();
  const run=await second.start();
  await run.step("Withdraw");
  assert.equal(second.posts[4].body,"Line 4\nUnchanged");
  assert.equal(second.posts[4].editVersion,3);
  await assert.rejects(run.step("Apply"));
});
test("missing denominator, different audience, paid or confounded results do not produce lift",async()=>{
  const {start,save,measure}=fixture();
  await assert.rejects(save(measure(0),{...actor,id:""}));
  await assert.rejects(save(measure(4)));
  const {results}=await start();
  const m=results[0];
  assert.equal(metric({...m,impressions:0}),null);
  assert.equal(metric({...m,clicks:null}),null);
  for(const patch of [{traffic:"Paid"},{audience:"industry"},{hours:"72"},{confound:"promotion"},{format:"Album"}] as const){
    const peers=results.map(r=>({...r,...patch}));
    assert.match(comparison(m,peers).summary,/Insufficient/);
  }
});
test("only explicit, approved own edits; private preferences cannot become team rules by default",async()=>{
  process.env.NEXTAUTH_SECRET="unit-test-only";
  const {tx,posts,rows,save,start,read}=fixture();
  await start();
  const edit=rows.find(r=>r.action==="social.post.edit")!.id;
  const rule={action:"rule",edit,scope:"Personal",tip:"Open with a question",accepted:"on"};
  await assert.rejects(save(rule));
  Object.assign(posts[4],{approvedAt:new Date(),status:"approved"});
  await assert.rejects(save(rule,{...actor,id:"someone"}));
  await assert.rejects(save({...rule,scope:"Team"}));
  await save(rule);
  assert.equal((await read()).rules.length,1);
  assert.deepEqual((await ledger(tx,"someone")).rules,[]);
  assert.ok(!rows[0].detail.includes("question"));
  await save({...rule,tip:"Disabled"});
  assert.equal((await read()).rules[0].tip,"Disabled");
  await save({...rule,scope:"Team"},{...actor,team:true});
  assert.equal((await ledger(tx,"someone")).rules[0].scope,"Team");
});
