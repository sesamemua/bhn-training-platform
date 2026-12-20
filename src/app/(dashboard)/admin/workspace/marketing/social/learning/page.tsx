import Link from "next/link";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { linkedinSnapshot } from "@/lib/metrics/linkedin";
import { ledger, saveLearning } from "@/lib/social/learning-store";
import { comparison, display, goals, outcome, tips } from "@/lib/social/learning";
import { SocialChangeDetail } from "@/lib/social/edit-history";
import { socialCopyReviewPath } from "@/lib/social/copy-review";

const base="/admin/workspace/marketing/social";
const path=base+"/learning";
const button="rounded-md bg-brand-700 px-3 py-2 text-sm font-semibold text-white";
const input="block w-full min-w-0 rounded-md border border-line bg-card-solid p-2 text-fg";
const grid="grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
const row="space-y-3 border-b border-line py-4";
async function staff(){
  const session=await requireRole("admin");
  const user=session.user as {id?:string;role?:string;name?:string};
  if(!user?.id) throw Error("Forbidden");
  return {id:user.id,team:user.role==="superadmin",name:user.name??"Editor"};
}
async function submit(form:FormData){
  "use server";
  const actor=await staff();
  let ok=true;
  try{
    await prisma.$transaction(tx=>saveLearning(tx,actor,Object.fromEntries(form)),{isolationLevel:"Serializable"});
  }catch{ok=false}
  redirect(path+(ok?"?saved=1":"?conflict=1"));
}
export default async function Learning({searchParams}:{searchParams:Promise<{saved?:string;conflict?:string}>}){
  const actor=await staff();
  const params=await searchParams;
  const [data,posts,edits,snapshot]=await Promise.all([
    ledger(prisma,actor.id),
    prisma.socialPost.findMany({where:{status:{in:["draft","approved","published"]}},orderBy:{publishedAt:{sort:"desc",nulls:"last"}},
      select:{id:true,body:true,status:true,editVersion:true,publishedAt:true}}),
    prisma.auditLog.findMany({where:{actorId:actor.id,action:"social.post.edit",targetType:"socialPost"},orderBy:{createdAt:"desc"},take:100}),
    linkedinSnapshot().catch(()=>null)
  ]);
  const drafts=posts.filter(p=>p.status==="draft");
  const published=posts.filter(p=>p.status==="published"&&p.publishedAt);
  const rules=data.rules.filter(r=>r.scope==="Team" && r.tip!=="Disabled");
  const title=(id:string)=>posts.find(p=>p.id===id)?.body.slice(0,72)??id;
  const approved=edits.flatMap(e=>{
    const p=posts.find(p=>p.id===e.targetId && p.status!=="draft");
    if(!p)return [];
    try{
      const change=SocialChangeDetail.parse(JSON.parse(e.detail!));
      return change.version===p.editVersion && change.after===p.body?[{id:e.id,p,change}]:[];
    }catch{return []}
  });
  const ruleForm=(edit:string,scope:string)=><form key={scope} action={submit} className="flex flex-wrap items-center gap-2">
    <input type="hidden" name="action" value="rule"/><input type="hidden" name="edit" value={edit}/>
    <input type="hidden" name="scope" value={scope}/>
    <label>{scope} <select name="tip" className="bg-card-solid" required defaultValue=""><option value="">Choose preference</option>{[...tips,"Disabled"].map(t=><option key={t}>{t}</option>)}</select></label>
    <label><input type="checkbox" required name="accepted"/> Confirm {scope==="Team"?"team decision":"my choice"}</label>
    <button className={button}>Save</button></form>;
  return <main className="mx-auto max-w-5xl space-y-7 break-words pb-12 text-fg">
    <Link className="underline" href={base}>Back to Social</Link>
    <h1 className="text-2xl font-bold">Performance &amp; next experiment</h1>
    {params.conflict&&<p role="alert">Not saved. Check the version, approval, observation window and duplicate results. Refresh before retrying.</p>}
    {params.saved&&<p role="status">Saved. Nothing was published.</p>}
    <section><h2 className="text-xl font-semibold">Experiment briefs</h2>
    {!data.plans.length&&<p>No briefs yet. Start with a published result below.</p>}
    {data.plans.map(p=>{
      const result=outcome(p,data.results);
      const source=data.results.find(r=>r.stamp===p.source);
      const draft=drafts.some(d=>d.id===p.id);
      return <article key={p.key} className={row}>
        <strong>{p.status} · <Link className="underline" href={base+"?post="+p.id}>{title(p.id)}</Link></strong>
        <p><a className="underline" href={"#"+p.source}>{source?.goal} · {source?.opening}</a> · {p.rationale}</p>
        <p>{p.tip} · Keep topic, audience, media, timing and distribution similar.</p>
        <p><del>{p.original.split("\n")[0]}</del> → <strong>{p.opening}</strong></p>
        <p>{result??(p.status==="Applied"?"Waiting for a matching published version and results.":"")}</p>
        <form action={submit} className="flex flex-wrap gap-2">
          <input type="hidden" name="action" value="step"/><input type="hidden" name="plan" value={p.key}/>
          {(p.status==="Brief"?["Apply","Withdraw"]:p.status==="Applied"?[...(draft?["Withdraw"]:[]),...(result&&!result.startsWith("Not comparable")?["Keep"]:[]),"Revise","Discard"]:[]).map(s=>
            <button key={s} className={button} name="step" value={s}>{s==="Apply"?"Apply to draft":s}</button>)}
        </form>
      </article>})}</section>
    <section className="space-y-3"><h2 className="text-xl font-semibold">LinkedIn · published results</h2>
    <p className="text-sm">No private analytics feed. Public counts are cumulative, not fixed-window results. A click is not a conversion.</p>
    {snapshot?.posts?.length?<details><summary>Public activity · not used for comparisons</summary>
    {snapshot.posts.map(p=><p key={p.url}><a className="underline" href={p.url}>{p.text}</a> · {p.reactions} reactions · {p.comments} comments</p>)}</details>:<p>Public activity unavailable.</p>}
    {!published.length&&<p>No dated publications.</p>}
    {published.map(p=><details key={p.id} className={row}><summary className="cursor-pointer font-semibold">{p.publishedAt!.toISOString().slice(0,10)} · {title(p.id)} · v{p.editVersion}</summary>
      <p className="whitespace-pre-wrap">{p.body}</p>
      <form action={submit} className="space-y-3">
        <input type="hidden" name="action" value="measure"/><input type="hidden" name="id" value={p.id}/><input type="hidden" name="version" value={p.editVersion}/>
        <div className={grid}>
          <label>Goal<select className={input} name="goal">{goals.map(g=><option key={g}>{g}</option>)}</select></label>
          <label>Audience<input required className={input} name="audience" maxLength={100}/></label>
          <label>Distribution<select className={input} name="traffic"><option>Organic</option><option>Paid</option></select></label>
          <label>First hours<select className={input} name="hours">{[24,72,168].map(h=><option key={h} disabled={Date.now()<p.publishedAt!.getTime()+h*3600000||data.results.some(r=>r.id===p.id&&Number(r.hours)===h)}>{h}</option>)}</select></label>
          {["Impressions","Interactions","Clicks","Conversions"].map(k=><label key={k}>{k}<input className={input} type="number" min="0" name={k.toLowerCase()}/></label>)}
          <label>Report reference<input className={input} name="reference" required maxLength={100}/></label>
          <label>Confounding factors<input className={input} name="confound" maxLength={160}/></label>
        </div>
        <p className="text-sm">Leave unknown counts blank. Interactions = reactions + comments + reposts. Conversions = confirmed applications attributed to clicks.</p>
        <label className="block"><input type="checkbox" required name="verified"/> I verified this version, publication time and first-window counts against the authorized report.</label>
        <button className={button}>Record result</button>
      </form></details>)}
    {!data.results.length&&<p>No verified windows. No performance conclusions yet.</p>}
    {data.results.map(m=>{
      const c=comparison(m,data.results);
      return <article className={row} key={m.stamp} id={m.stamp}>
        <Link className="font-bold underline" href={base+"?post="+m.id}>{m.opening} · v{m.version}</Link>
        <p>{m.audience} · {m.stream} · {m.traffic} · {m.format} · {m.hours}h · {m.reference}</p>
        <p>{m.goal} <strong className="text-xl">{display(m)}</strong> · {c.summary}</p>
        <p>Impressions {m.impressions??"—"} · Interactions {m.interactions??"—"} · Clicks {m.clicks??"—"} · Confirmed applications {m.conversions??"—"}</p>
        <details><summary>{c.peers.length} matched posts · prior 180 days</summary>{c.peers.map(r=><p key={r.stamp}><a className="underline" href={"#"+r.stamp}>{r.opening}</a> · {display(r)}</p>)}</details>
        <p>Hypothesis: the opening may affect attention. {c.tip}. Timing, reach and topic may also differ. Not causal.</p>
        {drafts.map(d=><details key={d.id}><summary>Test in: {title(d.id)}</summary>
          <form action={submit} className="space-y-2">
            <input type="hidden" name="action" value="plan"/><input type="hidden" name="source" value={m.stamp}/>
            <input type="hidden" name="id" value={d.id}/><input type="hidden" name="version" value={d.editVersion}/>
            <label>Brief<select name="rule" className={input}><option value="">{c.tip}</option>{rules.map(r=><option key={r.key} value={r.key}>{r.tip} · {r.name}</option>)}</select></label>
            <label>Replace only the first line<input required className={input} name="opening" maxLength={300} defaultValue={d.body.split("\n")[0]}/></label>
            <button className={button}>Save brief</button>
          </form></details>)}
        {!drafts.length&&<p>Create a draft in Social to run a test.</p>}
      </article>})}</section>
    <section><h2 className="text-xl font-semibold">Editorial preferences</h2>
      <p>Edits are one-off unless explicitly adopted. Personal preferences stay private. Only superadmins can confirm team rules.</p>
      <Link className="underline" href="/admin/workspace/reviewer-feedback">Review history</Link>
      {data.rules.map(r=><div className={row} key={r.key}>{r.scope} · {r.name} · {r.tip} · Edit {r.edit}{r.owner===actor.id&&(r.scope==="Personal"||actor.team)&&ruleForm(r.edit,r.scope)}</div>)}
      {!approved.length&&<p>No current approved edits by you.</p>}
      {approved.map(({p,id,change})=><details className={row} key={id}><summary>{title(p.id)} · v{p.editVersion} · {id}</summary>
        <Link className="underline" href={socialCopyReviewPath(p.id)}>Review source</Link>
        <p><del>{change.before}</del></p><p>{change.after}</p>
        {ruleForm(id,"Personal")}{actor.team&&ruleForm(id,"Team")}
      </details>)}
    </section>
  </main>;
}
