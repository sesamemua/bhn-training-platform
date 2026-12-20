import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { editSocialPost } from "./edit";
import { SocialChangeDetail } from "./edit-history";
import { socialPhotos } from "./photos";
import { command, comparison, outcome, revised, type Ledger, type Measurement, type Plan, type Post, type Rule } from "./learning";

type Db=Prisma.TransactionClient;
type Actor={id:string;name:string;team:boolean};
const action="social.learning.v1";
const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
export function stamp(p:Post){
  return hash(JSON.stringify([p.id,p.editVersion,p.body,p.assetUrl,p.assetSpec,p.publishedAt]));
}
function personalKey(actor:string){
  const secret=process.env.NEXTAUTH_SECRET;
  if(!secret) throw Error("Private storage unavailable");
  return createHash("sha256").update("social:personal:"+actor+":"+secret).digest();
}
function seal(value:string,actor:string){
  const iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",personalKey(actor),iv);
  return Buffer.concat([iv,cipher.update(value,"utf8"),cipher.final(),cipher.getAuthTag()]).toString("base64");
}
function open(value:string,actor:string){
  const b=Buffer.from(value,"base64");
  const cipher=createDecipheriv("aes-256-gcm",personalKey(actor),b.subarray(0,12));
  cipher.setAuthTag(b.subarray(-16));
  return Buffer.concat([cipher.update(b.subarray(12,-16)),cipher.final()]).toString();
}
export async function ledger(tx:Db,actor:string):Promise<Ledger>{
  const rows=await tx.auditLog.findMany({where:{action,OR:[{targetType:"socialLearning"},{targetType:"socialPrivate",actorId:actor}]},
    orderBy:[{createdAt:"desc"},{id:"desc"}],select:{detail:true,targetType:true,actorId:true}});
  const data:Ledger={results:[],rules:[],plans:[]};
  for(const row of rows){
    if(!row.detail) continue;
    const personal=row.targetType==="socialPrivate";
    if(personal && row.actorId!==actor) continue;
    const item=JSON.parse(personal?open(row.detail,actor):row.detail) as Plan|Rule|Measurement;
    if(item.action==="measure") data.results.push(item);
    if(item.action==="rule" && !data.rules.some(r=>r.key===item.key)) data.rules.push(item);
    if(item.action==="plan" && !data.plans.some(p=>p.key===item.key)) data.plans.push(item);
  }
  return data;
}
export async function saveLearning(tx:Db,actor:Actor,raw:unknown,now=Date.now()){
  if(!actor.id) throw Error("Forbidden");
  const c=command.parse(raw);
  const data=await ledger(tx,actor.id);
  async function record(item:Plan|Measurement|Rule,unique?:string){
    const privateRule=item.action==="rule" && item.scope==="Personal";
    const json=JSON.stringify(item);
    await tx.auditLog.create({data:{actorId:actor.id,action,targetType:privateRule?"socialPrivate":"socialLearning",
      targetId:item.action==="measure"?item.id:item.key,detail:privateRule?seal(json,actor.id):json,
      ...(unique?{id:"learning:"+hash(unique)}:{})}});
  }
  if(c.action==="rule"){
    if(c.scope==="Team"&&!actor.team) throw Error("Team access required");
    const edit=await tx.auditLog.findFirstOrThrow({where:{id:c.edit,targetType:"socialPost",action:"social.post.edit",actorId:actor.id}});
    const change=SocialChangeDetail.parse(JSON.parse(edit.detail!));
    if(change.before===change.after) throw Error("No edit");
    const post=await tx.socialPost.findUniqueOrThrow({where:{id:edit.targetId!}});
    if(c.tip!=="Disabled" && (post.editVersion!==change.version || post.body!==change.after ||
        !post.approvedAt || !["approved","published"].includes(post.status))) throw Error("Edit not approved");
    return record({...c,key:hash(c.scope+actor.id+c.edit),owner:actor.id,name:actor.name});
  }
  if(c.action!=="step"){
    const post=await tx.socialPost.findUniqueOrThrow({where:{id:c.id}});
    if(post.editVersion!==c.version) throw Error("Version changed");
    if(c.action==="measure"){
      if(post.status!=="published"||!post.publishedAt||post.publishedAt.getTime()+Number(c.hours)*3600000>now)
        throw Error("Window incomplete");
      const format=socialPhotos(post.assetSpec).length>1?"Album":post.assetUrl||socialPhotos(post.assetSpec).length?"Image":"Text";
      if([c.impressions,c.interactions,c.clicks,c.conversions].every(v=>v===null)) throw Error("Missing counts");
      const fingerprint=stamp(post);
      const item={...c,stamp:hash(fingerprint+c.hours),published:post.publishedAt.getTime(),
        opening:post.body.split("\n")[0],format,stream:post.stream};
      return record(item,"result:"+post.id+":"+c.hours);
    }
    const source=data.results.find(r=>r.stamp===c.source);
    const rule=data.rules.find(r=>r.key===c.rule && r.scope==="Team" && r.tip!=="Disabled");
    if(!source || (c.rule&&!rule) || post.status!=="draft" || post.body===revised(post.body,c.opening) ||
       post.id===source.id || data.plans.some(p=>p.id===post.id && ["Brief","Applied"].includes(p.status))) throw Error("Invalid brief");
    const insight=comparison(source,data.results);
    return record({...c,key:hash(c.id+c.version+JSON.stringify(c)+now),status:"Brief",original:post.body,
      tip:rule?.tip??insight.tip,rationale:insight.summary+" · peers: "+insight.peers.map(r=>r.id).join(", ")});
  }
  const plan=data.plans.find(p=>p.key===c.plan);
  if(!plan) throw Error("Missing plan");
  const post=await tx.socialPost.findUniqueOrThrow({where:{id:plan.id}});
  const next=revised(plan.original,plan.opening);
  if(c.step==="Apply"||c.step==="Withdraw"){
    const apply=c.step==="Apply";
    if(!apply && plan.status==="Brief") return record({...plan,status:"Withdrawn"},plan.key+plan.status);
    if(post.status!=="draft" || post.body!==(apply?plan.original:next) || post.editVersion!==(apply?plan.version:plan.applied) ||
      plan.status!==(apply?"Brief":"Applied") || (apply && plan.rule && !data.rules.some(r=>r.key===plan.rule&&r.tip===plan.tip)))
      throw Error("Stale or locked");
    const result=await editSocialPost(tx,actor.id,{id:post.id,expectedVersion:post.editVersion,body:apply?next:plan.original,trackChanges:true});
    if(result.status!==200 || result.result.post?.body!==(apply?next:plan.original)) throw Error("Edit conflict");
    return record({...plan,status:apply?"Applied":"Withdrawn",applied:apply?post.editVersion+1:undefined},plan.key+plan.status);
  }
  const result=outcome(plan,data.results);
  if(plan.status!=="Applied" || (c.step==="Keep" && (!result || result.startsWith("Not comparable") || post.body!==next || post.editVersion!==plan.applied)))
    throw Error("No matched outcome");
  return record({...plan,status:c.step},plan.key+plan.status);
}
