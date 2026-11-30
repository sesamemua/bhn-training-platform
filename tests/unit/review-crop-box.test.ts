import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { createCropBox, type CropRect } from '../../src/lib/images/crop-box';
import { reportCropRect, reportCropPlacement } from '../../src/lib/images/report-crop-box';
import { projectImagePoint, type CropPlacement } from '../../src/lib/images/head-crop';
import { workshopPhotoSpace } from '../../src/lib/symposium-report/photos';
import { reportSchema } from '../../src/lib/symposium-report/document';
import { editorialAction } from '../../src/lib/symposium-report/editorial';

test('shared crop interaction resizes, moves, clamps and cleans up without saving content', () => {
 const dom=new JSDOM('<div style="position:absolute;overflow:auto"></div>'),host=dom.window.document.querySelector('div')!;
 let rect:CropRect={left:.2,top:.2,width:.5,height:.5},disabled=false,writes=0;
 const api=createCropBox({host,read:()=>rect,write:r=>{rect=r;writes++;},disabled:()=>disabled,ratio:()=>1});
 const box=host.querySelector<HTMLElement>('[data-crop-box]')!,handle=host.querySelector<HTMLElement>('[data-crop-handle="se"]')!;
 handle.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));
 assert.ok(Math.abs(rect.width-.49)<1e-9);assert.equal(rect.width,rect.height);assert.equal(rect.left,.2,'resize does not also bubble into move');
 box.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',shiftKey:true,bubbles:true}));assert.equal(rect.left,.25);
 for(let i=0;i<30;i++)box.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowDown',shiftKey:true,bubbles:true}));
 assert.ok(rect.top+rect.height<=1);const before=writes;disabled=true;
 handle.dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(writes,before);
 api.refresh();assert.equal(box.hidden,true);api.destroy();assert.equal(host.children.length,0);assert.equal(host.style.position,'absolute');assert.equal(host.style.overflow,'auto');dom.window.close();
});

test('pointer crop selection uses normalized coordinates and stops after pointer release',()=>{
 const dom=new JSDOM('<div></div>'),host=dom.window.document.querySelector('div')!;
 host.getBoundingClientRect=()=>({width:400,height:200,left:0,top:0,right:400,bottom:200,x:0,y:0,toJSON(){}});
 let rect:CropRect={left:.1,top:.1,width:.5,height:.5};const api=createCropBox({host,read:()=>rect,write:r=>{rect=r;}});
 const event=(type:string,x:number,y:number)=>new dom.window.MouseEvent(type,{clientX:x,clientY:y,button:0,bubbles:true});
 host.querySelector('[data-crop-box]')!.dispatchEvent(event('pointerdown',40,20));dom.window.dispatchEvent(event('pointermove',80,40));
 assert.equal(rect.left,.2);assert.equal(rect.top,.2);dom.window.dispatchEvent(event('pointerup',80,40));dom.window.dispatchEvent(event('pointermove',120,60));assert.equal(rect.left,.2);api.destroy();dom.window.close();
});

test('report crop region matches rendered geometry and round-trips placement including turns and mirrors',()=>{
 const image={width:1600,height:1069},frame={width:684,height:300};
 for(const rotate of [0,90,180,270] as const)for(const flip of [false,true]){
  const p:CropPlacement={x:55,y:48,fit:'cover',zoom:175,rotate,flip},r=reportCropRect(p,image,frame);
  const points=[{x:r.left,y:r.top},{x:r.left+r.width,y:r.top+r.height}].map(q=>projectImagePoint(q,image,frame,p));
  assert.ok(Math.abs(Math.min(...points.map(q=>q.x)))<1e-6);assert.ok(Math.abs(Math.max(...points.map(q=>q.x))-frame.width)<1e-6);
  assert.ok(Math.abs(Math.min(...points.map(q=>q.y)))<1e-6);assert.ok(Math.abs(Math.max(...points.map(q=>q.y))-frame.height)<1e-6);
  const next=reportCropRect({...p,...reportCropPlacement(r,p,image,frame)},image,frame);for(const k of ['left','top','width','height'] as const)assert.ok(Math.abs(r[k]-next[k])<.006);
 }
});

test('original aspect metadata is validated and reserved by the report pagination ruler',()=>{
 const page={id:'pitch-competition',label:'Ignited',title:'Ignited',text:'Panel [[photos:3]]',frames:1,showCaptions:false,photos:{'workshop-3-1':{file:'panel-1-1.webp',x:50,y:50,fit:'whole' as const,aspectRatio:1600/1069}}};
 assert.equal(workshopPhotoSpace(page,'3'),337/(1600/1069)+13);
 const report={cover:{title:'Report',theme:'Theme',date:'2026'},pages:[page],back:{title:'Connect',text:'Community'}};
 assert.equal(reportSchema.safeParse(report).success,true);assert.equal(reportSchema.safeParse({...report,pages:[{...page,photos:{'workshop-3-1':{...page.photos['workshop-3-1'],aspectRatio:0}}}]}).success,false);
});

test('updated and archived training-platform labels retain the same verified destination',()=>{
 const page={id:'program-impact',label:'Programs',title:'Programs',text:'',frames:1};
 const old=editorialAction(page,{kind:'paragraph',text:'BioHubNet Online Training Platform',start:0});
 assert.ok(old);assert.equal(editorialAction(page,{kind:'paragraph',text:'Open BioHubNet Online Training Platform',start:0}),old);
});
