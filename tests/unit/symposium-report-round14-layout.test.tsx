import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {createRequire} from 'node:module';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {JSDOM} from 'jsdom';
import {founderPanelRange} from '../../src/lib/symposium-report/innovation-layout';
import {reportBlocks} from '../../src/lib/symposium-report/paginate';
import {workshopPhotoSpace,workshopTileHeight} from '../../src/lib/symposium-report/photos';
import type {ReportPage} from '../../src/lib/symposium-report/document';
import type {ReportPaper} from '../../src/components/workspace/symposium-report/ReportPaper';
const page:ReportPage={id:'pitch-competition',label:'Training Week',title:'Innovation Ignited',frames:1,text:'## Founder Journey Panel: Revised title\n[[photos:3]]\n\nFounder introduction.\n\nModerator: Example moderator\n\nPanelists: Example panelists\n\nComplete closing paragraph.\n\n## Venture Showcases\n\nShowcase description.\n\n## Pitch competition Winners:\n\nFirst winner.\n\n## Venture Showcase Winners:\n\nSecond winner.\n\n[[photos:4]]',photos:{'workshop-3-1':{file:'panel-1-1.webp',x:50,y:50,fit:'whole',aspectRatio:1600/1069},...Object.fromEntries([1,2,3].map(n=>['workshop-4-'+n,{file:'training-innovation-ignited-2.webp',x:50,y:28,fit:'cover'}]))}};

test('founder photo groups only its own complete copy and stays anchored after heading edits',()=>{
 const blocks=reportBlocks(page.text),range=founderPanelRange(page,blocks)!;assert.ok(range);assert.equal(blocks[range.start].photoRow,'3');assert.equal(blocks[range.end].text,'Venture Showcases');assert.deepEqual(blocks.slice(range.start+1,range.end).map(b=>b.text),['Founder introduction.','Moderator: Example moderator','Panelists: Example panelists','Complete closing paragraph.']);assert.equal(founderPanelRange({...page,id:'unrelated'},blocks),null);
 assert.equal(workshopTileHeight(page,'1'),142);assert.equal(workshopTileHeight(page,'4'),150);assert.equal(workshopPhotoSpace(page,'4'),150+34+13);
});

test('combined session retains semantic edit targets, complete copy and all photographs',async()=>{
 const bundle=await build({stdin:{contents:'export {ReportPaper} from "./src/components/workspace/symposium-report/ReportPaper";',resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',external:['react','react-dom','react-dom/*'],plugins:[{name:'styles',setup(b){b.onResolve({filter:/\.css$/},()=>({path:'styles',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default {}'}));}}]});
 const mod={exports:{}as{ReportPaper:typeof ReportPaper}};new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
 const blocks=reportBlocks(page.text),html=renderToStaticMarkup(React.createElement(mod.exports.ReportPaper,{report:{cover:{title:'Report',theme:'Theme',date:'2026'},pages:[page],back:{title:'Back',text:'Community'}},layout:[{page,columns:1,frames:[blocks],photoHeights:[0],hasWorkshops:true}],active:{id:page.id,index:0},ready:false,edit:null,recommendations:{},onSelect(){},onTyping(){}}));
 const doc=new JSDOM(html).window.document,article=doc.querySelector('article[data-section="pitch-competition"]')!,group=doc.querySelector('[aria-label="Founder panel photograph and session details"]')!;assert.ok(group);assert.equal(group.previousElementSibling?.textContent,'Founder introduction.');assert.match(group.textContent!,/Moderator:[\s\S]*Panelists:[\s\S]*Complete closing paragraph/);assert.doesNotMatch(group.textContent!,/Showcase description/);assert.equal(article.querySelectorAll('figure[data-report-photo]').length,4);
 for(const block of blocks.filter(b=>b.text))assert.ok([...article.querySelectorAll('[data-report-text-start]')].some(n=>n.textContent===block.text),block.text+' retained as one target');
 assert.deepEqual([...article.querySelectorAll('h3[data-report-heading-kind="label"]')].map(n=>n.textContent),['Pitch competition Winners:','Venture Showcase Winners:']);
});
