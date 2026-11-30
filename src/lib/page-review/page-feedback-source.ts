import { createCommentAutosave } from './comment-autosave';

/** Shared paged-review feedback adapter. Non-paged surfaces keep their existing composers. */
export function pageFeedbackSource(): string {
  return String.raw`
  var createPageFeedbackAutosave=(function(__name){return (${createCommentAutosave.toString()});})(function(value){return value;});
  var pageFeedbackEditors=new Map();
  function pageFeedbackCleanup(){pageFeedbackEditors.forEach(function(editor){editor.controller.destroy();});pageFeedbackEditors.clear();}
  function attachPageFeedback(host,page,frame){
    var round=state.pageRound,viewer=state.viewer&&state.viewer.id;
    if(!viewer)return;
    var identity=String(round)+':'+viewer,existing=pageFeedbackEditors.get(frame);
    var previous=existing&&existing.controller.state(),savedNote=previous&&state.comments.find(function(c){return c.id===previous.commentId;});
    if(existing&&existing.identity===identity&&(!previous.commentId||savedNote&&savedNote.status==='open'||previous.dirty||previous.saving)){existing.box.setAttribute('aria-label','Page feedback: '+(page.getAttribute('aria-label')||frame));existing.box.disabled=isLocked();existing.retry.disabled=isLocked();return;}
    if(existing)existing.controller.destroy();host.textContent='';host.setAttribute('data-notes-round',String(round));
    var key='bhn-page-feedback:'+endpoint+':'+viewer+':'+round+':'+frame,initial={value:'',saved:'',commentId:null,requestKey:crypto.randomUUID()};
    try{var recovered=JSON.parse(localStorage.getItem(key)||'null');if(recovered&&typeof recovered.value==='string'&&typeof recovered.saved==='string'&&typeof recovered.requestKey==='string')initial=recovered;}catch{}
    var storedNote=state.comments.find(function(c){return c.id===initial.commentId;});
    if(initial.commentId&&initial.value.trim()===initial.saved){if(!storedNote||storedNote.status!=='open')initial={value:'',saved:'',commentId:null,requestKey:crypto.randomUUID()};else initial.value=initial.saved=storedNote.body;}
    var label=page.getAttribute('aria-label')||frame,title=make('label','','Page feedback'),box=make('textarea',''),status=make('p','bhn-page-feedback-status'),retry=make('button','bhn-rv-link-btn','Retry'),discard=make('button','bhn-rv-link-btn','Discard unsaved changes');
    box.id='page-feedback-'+frame;title.htmlFor=box.id;box.setAttribute('aria-label','Page feedback: '+label);box.placeholder='Anything to add or change on this page? Saves automatically.';box.maxLength=4000;box.value=initial.value;status.setAttribute('role','status');retry.type='button';discard.type='button';
    var editor={identity:identity,box:box,retry:retry,controller:null};
    var controller=createPageFeedbackAutosave({initial:initial,canSave:function(){return !isLocked()&&!!state.viewer&&state.viewer.id===viewer&&state.pageRound===round&&state.review.round===round;},
      save:async function(body,previous){
        while(state.saving){await new Promise(function(resolve){setTimeout(resolve,150);});if(!root.isConnected||isLocked()||state.pageRound!==round)throw new Error('Not saved · this round is locked or unavailable. Your text is retained in this browser.');}
        if(!root.isConnected||isLocked()||state.pageRound!==round)throw new Error('Not saved · this round is locked or unavailable. Your text is retained in this browser.');
        state.saving=true;reportDraftStatus();
        try{
          var anchors=anchorsFor(page);anchors.anchorQuote=null;anchors.anchorBlock=(page.getAttribute('aria-label')||frame)+' · Page feedback';
          var payload=previous.commentId?{commentId:previous.commentId,body:body,expectedBody:previous.saved}:Object.assign({body:body,parentId:null,requestKey:previous.requestKey},anchors);
          var response=await writeReportComment(previous.commentId?'editComment':'addComment',payload),data=await response.json().catch(function(){return {};});
          if(!response.ok||!data.ok)throw new Error(data.error||'Could not save feedback. Your text is retained; use Retry.');
          var comments=data.review&&data.review.comments||data.comments||[],saved=data.comment|| (previous.commentId?comments.find(function(c){return c.id===previous.commentId;}):comments.slice().reverse().find(function(c){return !c.parentId&&c.round===round&&c.authorUserId===viewer&&c.anchorKey===anchors.anchorKey&&c.body===body;}));
          if(!saved)throw new Error('Could not confirm feedback was saved. Your text is retained; use Retry.');
          await loadComments(false);return{commentId:saved.id};
        }finally{state.saving=false;reportDraftStatus();render();}
      },
      change:function(snapshot,message,dirty,saving){
        try{localStorage.setItem(key,JSON.stringify(snapshot));}catch{}
        if(dirty||saving)reportPageDrafts.set(frame,snapshot.value.trim()||'Pending page feedback');else reportPageDrafts.delete(frame);
        status.textContent=message;retry.hidden=!dirty||saving||message.startsWith('Not saved yet');
        discard.hidden=!dirty||saving;box.disabled=isLocked();retry.disabled=saving||isLocked();reportDraftStatus();
      }});
    editor.controller=controller;pageFeedbackEditors.set(frame,editor);box.addEventListener('input',function(){controller.input(box.value);});box.addEventListener('blur',function(){void controller.flush();});retry.addEventListener('click',function(){void controller.flush();});discard.addEventListener('click',function(){var latest=state.comments.find(function(c){return c.id===controller.state().commentId;});controller.discard(latest?{body:latest.body,commentId:latest.id}:undefined);box.value=controller.state().value;});
    host.append(title,box,status,retry,discard);
  }
  `;
}
