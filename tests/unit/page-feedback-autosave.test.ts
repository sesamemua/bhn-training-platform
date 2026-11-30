/* eslint-disable @typescript-eslint/no-explicit-any -- Isolated autosave API/DOM fixtures. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import {JSDOM} from 'jsdom';
import {createCommentAutosave} from '../../src/lib/page-review/comment-autosave';
import {overlaySource} from '../../src/lib/page-review/overlay-source';
const require=createRequire(import.meta.url),pause=(ms=30)=>new Promise(r=>setTimeout(r,ms));
const blank=()=>({value:'',saved:'',commentId:null,requestKey:'9f9f5d84-aedc-44b8-939b-d950469bb909'});

test('quiet autosave creates once, coalesces updates, and does not rewrite unchanged comments',async()=>{
 const writes:any[]=[],states:any[]=[];const c=createCommentAutosave({initial:blank(),delay:10,minimumGap:0,canSave:()=>true,save:async(body,p)=>{writes.push({body,id:p.commentId});return{commentId:'saved'};},change:(s,status,dirty)=>states.push({s,status,dirty})});
 c.input('First');c.input('First feedback');await pause();assert.deepEqual(writes,[{body:'First feedback',id:null}]);assert.equal(c.state().dirty,false);assert.match(states.at(-1).status,/Saved/);
 c.input('Updated feedback');await c.flush();assert.equal(writes.length,2);assert.equal(writes[1].id,'saved');await c.flush();assert.equal(writes.length,2);c.destroy();
});
test('typing during an in-flight save retains new text; failed or locked writes stay recoverable',async()=>{
 let allow=true,release:()=>void=()=>{},fail=false;const writes:string[]=[];const c=createCommentAutosave({initial:blank(),delay:10000,canSave:()=>allow,save:async(body)=>{writes.push(body);if(fail)throw Error('Network unavailable');await new Promise<void>(r=>release=r);return{commentId:'saved'};},change(){}});
 c.input('First draft');const saving=c.flush();c.input('Newer wording');release();await saving;assert.equal(c.state().value,'Newer wording');assert.equal(c.state().saved,'First draft');assert.equal(c.state().dirty,true);
 fail=true;await c.flush();assert.match(c.state().error,/Network/);assert.equal(c.state().value,'Newer wording');allow=false;await c.flush();assert.match(c.state().error,/locked/);assert.equal(writes.length,2);c.discard({body:'Latest colleague wording',commentId:'saved'});assert.equal(c.state().value,'Latest colleague wording');assert.equal(c.state().dirty,false);c.destroy();
});
function routeFixture(){
 const comments:any[]=[],events:string[]=[];const review={id:'symposium-2026-event-report',round:15,status:'open',title:'Report',url:'/review/report'};
 const db:any={pageReview:{findUnique:async()=>({...review,comments}),update:async()=>review},pageComment:{count:async()=>comments.length,findFirst:async({where}:any)=>comments.find(c=>c.id===where.id&&c.reviewId===where.reviewId),create:async({data}:any)=>{const c={...data,id:data.id||'manual',status:'open',createdAt:new Date()};comments.push(c);return c;},update:async({where,data}:any)=>Object.assign(comments.find(c=>c.id===where.id),data)},auditLog:{create:async()=>({})}};
 const mocks:any={'@/lib/prisma':{prisma:db},'@/lib/auth':{requireRole:async()=>({user:{id:'reviewer',name:'Reviewer',role:'admin'}})},'@/lib/symposium-report/document':{REPORT_ID:review.id},'@/lib/symposium-report/store':{reportTransaction:(run:any)=>run(db)},'@/lib/page-review/feedback-memory':{captureReviewFeedback:async(_db:any,_id:any,_rows:any,event:string)=>events.push(event)},'@/lib/page-review/mentions':{notifyReviewMentions:async()=>({sent:0})},'@/lib/page-review/brief':{buildBrief:()=>''},'@/lib/page-review/team-round':{isCurrentTeamFeedback:()=>true,visibleTeamRound:()=>1},'@/lib/social/copy-review':{SOCIAL_COPY_REVIEW_PREFIX:'social-',canReviewSocialCopy:()=>true},'@/lib/page-review/limits':{PAGE_REVIEW_COMMENT_LIMIT:1000}};
 const source=ts.transpileModule(readFileSync('src/app/api/workspace/page-review/[id]/route.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,route:any={};new Function('require','exports',source)((id:string)=>mocks[id]??require(id),route);
 return{comments,events,review,call:(data:object)=>route.POST(new Request('https://test/comments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({expectedRound:review.round,...data})}),{params:Promise.resolve({id:review.id})})};
}
test('autosave retries are idempotent, stale-body edits fail closed, and locked rounds reject writes',async()=>{
 const f=routeFixture(),add={action:'addComment',body:'Page feedback',requestKey:blank().requestKey,anchorKey:'#report-frame-summary-0'};
 assert.equal((await f.call(add)).status,200);assert.equal((await f.call(add)).status,200);assert.equal(f.comments.length,1);assert.deepEqual(f.events,['created']);
 assert.equal((await f.call({...add,body:'Different retry'})).status,409);
 const id=f.comments[0].id;f.comments[0].body='Colleague correction';assert.equal((await f.call({action:'editComment',commentId:id,body:'My stale draft',expectedBody:'Page feedback'})).status,409);assert.equal(f.comments[0].body,'Colleague correction');
 assert.equal((await f.call({action:'editComment',commentId:id,body:'Merged wording',expectedBody:'Colleague correction'})).status,200);assert.deepEqual(f.events,['created','baseline','edited']);
 f.review.status='exported';assert.equal((await f.call(add)).status,409);assert.equal(f.comments.length,1);f.review.status='open';f.review.round=16;assert.equal((await f.call({...add,expectedRound:15})).status,409);assert.equal(f.comments.length,1);
});
function overlayFixture(surface:'report'|'newsletter'|'social'|'website'='report'){
 const comments:any[]=[],writes:any[]=[];const html=surface==='report'?'<div data-report-tools-host></div><main data-report-paper><div id="report-frame-summary-0"><div data-report-page-notes="summary-0"></div><article data-print-page aria-label="Page 2"><p>Copy</p></article></div></main>':'<main><p>Copy</p></main>';
 const dom=new JSDOM('<!doctype html>'+html+'<script data-round="15">'+overlaySource('https://review.test/review','Review',true,surface==='report'||surface==='social'?'/comments':null,surface==='social'?'social':'report',{contextualHtml:surface==='newsletter',website:surface==='website'})+'</script>',{url:'https://review.test',runScripts:'dangerously',pretendToBeVisual:true,beforeParse(w){w.matchMedia=(()=>({matches:false,addEventListener(){},removeEventListener(){}}))as any;w.fetch=(async(url:string,init?:RequestInit)=>{if(url.includes('mentions'))return{ok:true,json:async()=>({notifications:[],people:[],items:[]})};if(init?.method==='POST'&&url==='/comments'){const d=JSON.parse(String(init.body));writes.push(d);let c=comments.find(c=>c.id===d.commentId);if(d.action==='addComment'){c={...d,id:'note',round:15,status:'open',authorUserId:'reviewer',authorName:'Reviewer',createdAt:new Date().toISOString()};comments.push(c);}else c.body=d.body;return{ok:true,json:async()=>({ok:true,comment:{id:c.id},review:{round:15,status:'open',comments}})};}return{ok:true,json:async()=>({ok:true,review:{round:15,status:'open'},viewer:{id:'reviewer',name:'Reviewer'},comments,comparison:null})};})as any;}});
 return{dom,writes,comments};
}
test('page feedback autosaves on blur, edits one thread, preserves input nodes and offers no submit button',async()=>{
 const f=overlayFixture();try{await pause(60);const w=f.dom.window,doc=w.document,box=doc.querySelector<HTMLTextAreaElement>('[data-report-page-notes] textarea')!;assert(box);assert.equal([...doc.querySelectorAll('button')].some(b=>b.textContent==='Add page comment'),false);
 box.value='Please adjust this page';box.dispatchEvent(new w.Event('input'));box.dispatchEvent(new w.Event('blur'));await pause(60);assert.equal(f.comments.length,1);assert.match(doc.querySelector('[data-report-page-notes] [role=status]')!.textContent!,/Saved/);assert.equal(doc.querySelector('[data-report-page-notes] textarea'),box);
 box.value='Please adjust this page and photo';box.dispatchEvent(new w.Event('input'));box.dispatchEvent(new w.Event('blur'));await pause(60);assert.equal(f.comments.length,1);assert.equal(f.comments[0].body,box.value);assert.equal(f.writes[1].expectedBody,'Please adjust this page');assert.equal(f.writes[1].expectedRound,15);assert.equal(doc.querySelector('[data-report-comments-dirty]')?.getAttribute('data-report-comments-dirty'),'false');
 }finally{f.dom.window.close();}
});
test('newsletter, social and website retain their explicit feedback composers without paged autosave writes',async()=>{
 for(const surface of ['newsletter','social','website']as const){const f=overlayFixture(surface);try{await pause(30);assert.equal(f.dom.window.document.querySelectorAll('[data-report-page-notes] textarea').length,0);assert.equal(f.writes.length,0);}finally{f.dom.window.close();}}
});
