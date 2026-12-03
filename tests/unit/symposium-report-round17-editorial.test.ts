import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialParts} from '../../src/lib/symposium-report/editorial';
import type {ReportPage} from '../../src/lib/symposium-report/document';
const page=(id:string):ReportPage=>({id,label:'Review',title:'Review',text:'',frames:1});
test('ENGAGE inline platform link retains the whole editable paragraph and stays scoped to the program page',()=>{
 const text='ENGAGE offers 60+ industry-aligned courses. These pathways enhance career readiness. Open BioHubNet Online Training Platform';
 const parts=editorialParts(page('program-impact'),{kind:'paragraph',text,start:0});
 assert.equal(parts.map(p=>p.text).join(''),text);
 assert.deepEqual(parts.filter(p=>p.href),[{text:'Open BioHubNet Online Training Platform',kind:'inlineLink',href:'https://app.biohubnet.ca/userlogin/'}]);
 assert.ok(editorialParts(page('other'),{kind:'paragraph',text,start:0}).every(p=>!p.href));
});
test('milestone keeps requested closing phrase together without changing source wording or later paragraphs',()=>{
 const text='In July 2026, BioHubNet expanded its reach from 14 Ontario institutions to over 40 institutions across Canada, broadening access to training, experiential learning, and entrepreneurial support for HQP nationwide.';
 const parts=editorialParts(page('program-impact'),{kind:'paragraph',text,start:0});
 assert.equal(parts.map(p=>p.text).join(''),text);
 assert.deepEqual(parts.at(-1),{text:'and entrepreneurial support for HQP nationwide.',kind:'milestoneEnding'});
 assert.ok(editorialParts(page('other'),{kind:'paragraph',text,start:0}).every(p=>p.kind!=='milestoneEnding'));
});
