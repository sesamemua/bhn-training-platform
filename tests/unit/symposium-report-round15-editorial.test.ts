import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialParts} from '../../src/lib/symposium-report/editorial';
import {reportBlocks} from '../../src/lib/symposium-report/paginate';
import {founderPanelRange} from '../../src/lib/symposium-report/innovation-layout';
import type {ReportPage} from '../../src/lib/symposium-report/document';
const page=(id:string):ReportPage=>({id,label:'Review',title:'Review',text:'',frames:1});
test('winner name emphasis preserves every character and one editable paragraph',()=>{
 for(const name of ['Brian Lu - Zearup Biomed, University of Toronto','Areej Zaidi - VascuBio Innovation, Toronto Metropolitan Univeristy','Zhengyanyan Leo Li - Ossiphora, University of Toronto','Polina Kargapovola - MYLA Health, McMaster University']){
 const block={kind:'bullet' as const,text:name+'\nOriginal description.',start:0},parts=editorialParts(page('pitch-competition'),block);assert.equal(parts.map(p=>p.text).join(''),block.text);assert.equal(parts[0].text,name);assert.equal(parts[0].kind,'panelLabel');assert.equal(parts[1].kind,'');
 }
});
test('Life Sciences Central is an inline link with unchanged surrounding copy',()=>{
 const text='All the pitching companies were given a chance to join Life Sciences Central, a joint platform led by MaRS Discovery District, OBIO and TIAP.';const parts=editorialParts(page('pitch-competition'),{kind:'paragraph',text,start:0});assert.equal(parts.map(p=>p.text).join(''),text);assert.deepEqual(parts.filter(p=>p.href),[{text:'Life Sciences Central',kind:'inlineLink',href:'https://lifesciencescentral.ca/'}]);assert.ok(editorialParts(page('other'),{kind:'paragraph',text,start:0}).every(p=>!p.href));
});
test('requested lead paragraphs are bold without swallowing role labels or other paragraphs',()=>{
 for(const id of ['structured-networking','discussion','symposium-feedback']){assert.equal(editorialParts(page(id),{kind:'paragraph',text:'Current lead copy.',start:0})[0].kind,'panelLabel');assert.equal(editorialParts(page(id),{kind:'paragraph',text:'Later paragraph.',start:100})[0].kind,'');}
 const roles=editorialParts(page('discussion'),{kind:'paragraph',text:'Discussion Lead: Example',start:0});assert.equal(roles[0].text,'Discussion Lead:');assert.equal(roles.at(-1)?.kind,'');assert.equal(editorialParts(page('symposium-feedback'),{kind:'paragraph',text:'Your responses go to the BioHubNet event-planning team.',start:900})[0].kind,'panelLabel');
});
test('founder introduction is identified independently from the photo and complete remaining narrative',()=>{
 const p=page('pitch-competition');p.text='## Founder Journey Panel: From Idea to Impact\n[[photos:3]]\n\nThe current introduction.\n\nModerator: Example\n\nPanelists: Names\n\nComplete longer discussion.\n\n## Venture Showcases';const b=reportBlocks(p.text),group=founderPanelRange(p,b)!;assert.equal(b[group.intro!].text,'The current introduction.');assert.equal(b[group.end].text,'Venture Showcases');assert.equal(b.filter(x=>x.text==='The current introduction.').length,1);
});
