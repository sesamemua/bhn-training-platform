import { z } from "zod";

const count = z.string().regex(/^\d{1,10}$/).transform(Number);
const optional = z.union([z.literal("").transform(()=>null), count]);
const key = z.string().trim().min(1).max(100);
const version = count;
export const goals = ["Impressions","Interactions per impression","Clicks per impression","Conversions per click"] as const;
export const tips = ["Open with a question","Lead with the benefit","Use a shorter first line"] as const;
const meta = { id:key, version };
export const command = z.discriminatedUnion("action", [
  z.object({action:z.literal("measure"), ...meta, audience:key.transform(v=>v.toLowerCase()), goal:z.enum(goals),
    traffic:z.enum(["Organic","Paid"]), hours:z.enum(["24","72","168"]), impressions:optional,
    interactions:optional, clicks:optional, conversions:optional, reference:key, confound:z.string().trim().max(160),
    verified:z.literal("on")}),
  z.object({action:z.literal("rule"), edit:key, scope:z.enum(["Personal","Team"]), tip:z.enum([...tips,"Disabled"]), accepted:z.literal("on")}),
  z.object({action:z.literal("plan"), source:key,...meta, opening:z.string().trim().min(1).max(300).regex(/^[^\r\n]+$/), rule:z.string().max(120)}),
  z.object({action:z.literal("step"), plan:key, step:z.enum(["Apply","Withdraw","Keep","Revise","Discard"])}),
]);
export type Input = z.output<typeof command>;
export type Measurement = Extract<Input,{action:"measure"}> & { published:number; opening:string; format:string; stream:string; stamp:string };
export type Rule = Extract<Input,{action:"rule"}> & {owner:string; name:string; key:string};
export type Plan = Extract<Input,{action:"plan"}> & {key:string; original:string; status:"Brief"|"Applied"|"Withdrawn"|"Keep"|"Revise"|"Discard"; tip:string; applied?:number; rationale:string};
export type Ledger = {results:Measurement[]; rules:Rule[]; plans:Plan[]};
export type Post = {id:string; body:string; editVersion:number; status:string; publishedAt:Date|null; stream:string; assetUrl:string|null; assetSpec:unknown};
export function metric(m:Measurement) {
  const {goal,impressions,interactions,clicks,conversions}=m;
  if(goal===goals[0]) return impressions;
  const n=goal===goals[1]?interactions:goal===goals[2]?clicks:conversions;
  const d=goal===goals[3]?clicks:impressions;
  return n==null || !d ? null : n*100/d;
}
export function display(m:Measurement,n=metric(m)){
  return n==null?"Not measurable":m.goal===goals[0]?n.toLocaleString("en-CA"):n.toFixed(2)+"%";
}
export function comparable(a:Measurement,b:Measurement){
  return a.goal===b.goal && a.hours===b.hours && a.traffic===b.traffic && a.audience===b.audience && a.format===b.format && a.stream===b.stream;
}
export function comparison(m:Measurement, all:Measurement[]){
  const peers=all.filter(p=>p.id!==m.id && comparable(m,p) && !p.confound && metric(p)!=null &&
    p.published<m.published && p.published>=m.published-180*86400000).sort((a,b)=>metric(a)!-metric(b)!);
  const n=peers.length, value=metric(m);
  const median=n?(metric(peers[Math.floor(n/2)])!+metric(peers[Math.floor((n-1)/2)])!)/2:null;
  const delta=value==null || median==null ? null:value-median;
  const summary=value==null?"Missing count or denominator":m.confound?"Confounded: "+m.confound:
    n<3?"Insufficient baseline ("+n+"/3 posts)":(delta!>0?"+":"")+delta!.toFixed(2)+(m.goal===goals[0]?" impressions":" pp")+" vs median "+display(m,median);
  const tip=m.opening.includes("?")?tips[1]:m.opening.length>90?tips[2]:tips[0];
  return {summary,peers,tip};
}
export function revised(body:string,opening:string){
  return body.replace(/^[^\n]*/,()=>opening);
}
export function outcome(plan:Plan,results:Measurement[]){
  const source=results.find(m=>m.stamp===plan.source);
  const next=results.find(m=>m.id===plan.id && m.version===plan.applied);
  if(!source || !next) return null;
  if(!comparable(source,next)||source.confound||next.confound||metric(source)==null||metric(next)==null||next.published<=source.published)
    return "Not comparable. Revise the experiment or discard it.";
  return display(source)+" → "+display(next)+" · "+comparison(next,results).summary+" · One pair, not causal.";
}
