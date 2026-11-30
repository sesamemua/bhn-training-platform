import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { JSDOM } from 'jsdom';
import { editorialParts } from '../../src/lib/symposium-report/editorial';
import { reportBlocks } from '../../src/lib/symposium-report/paginate';
import type { ReportPage } from '../../src/lib/symposium-report/document';
import type { ReportPaper } from '../../src/components/workspace/symposium-report/ReportPaper';

test('keynote bullet labels are bold without changing any source words or edit offsets', () => {
  const page: ReportPage = {id:'annual-symposium',label:'Symposium',title:'Annual Symposium',frames:1,text:"- Collaborate, don't compete: Work together.\n\n- Take Action and Drive Change: Build capacity."};
  for (const block of reportBlocks(page.text)) {
    const parts=editorialParts(page,block);
    assert.equal(parts.map(part=>part.text).join(''),block.text);
    assert.equal(parts[0].kind,'panelLabel');
    assert.ok(parts[0].text.endsWith(':'));
    assert.equal(parts[1].kind,'');
    assert.equal(editorialParts({...page,id:'other'},block).length,1,'unrelated lists keep their styling');
  }
});

test('percentage charts retain legends and data while showing an accurate center total without the removed headings', async () => {
  const bundle=await build({stdin:{contents:'export {ReportPaper} from "./src/components/workspace/symposium-report/ReportPaper";',resolveDir:process.cwd(),loader:'tsx'},bundle:true,write:false,platform:'node',format:'cjs',jsx:'automatic',external:['react','react-dom','react-dom/*'],plugins:[{name:'styles',setup(b){b.onResolve({filter:/\.css$/},()=>({path:'styles',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export default {}'}));}}]});
  const mod={exports:{} as {ReportPaper:typeof ReportPaper}};
  new Function('require','module','exports',bundle.outputFiles[0].text)(createRequire(import.meta.url),mod,mod.exports);
  const page:ReportPage={id:'symposium-at-a-glance',label:'Symposium',title:'Symposium At-a-Glance',text:'',frames:1,image:'registration',fillPhotos:false,registration:{unit:'participants',source:'Alison registration data',percentagesOnly:true,categories:[{label:'Academic',count:198},{label:'Industry',count:46},{label:'Government',count:14}],audience:{trainees:165,professionals:93}}};
  const report={cover:{title:'Report',theme:'Theme',date:'October'},pages:[page],back:{title:'Connect',text:'Community'}};
  const html=renderToStaticMarkup(React.createElement(mod.exports.ReportPaper,{report,layout:[{page,columns:1,frames:[[]],photoHeights:[0],hasWorkshops:false}],active:{id:'cover',index:0},ready:false,edit:null,recommendations:{},onSelect(){},onTyping(){}}));
  const doc=new JSDOM(html).window.document,chart=doc.querySelector('[data-dual="true"]')!;
  assert.deepEqual([...chart.querySelectorAll('svg text')].map(n=>n.textContent),['Attendees','258','Participant','mix']);
  assert.doesNotMatch(chart.textContent!,/Organization profile|HQP and professional participation/);
  assert.match(chart.getAttribute('aria-label')! ,/258 attendees/);
  assert.match(chart.textContent!,/Academic77%Industry18%Government5%ParticipantmixHQP64%Professionals36%/);
  assert.deepEqual(page.registration!.categories.map(c=>c.count),[198,46,14]);
});
