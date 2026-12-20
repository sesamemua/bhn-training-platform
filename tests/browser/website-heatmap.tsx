import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { chromium, expect } from "@playwright/test";
import labels from "../../src/lib/metrics/website-snapshots/labels.json";

async function main(){
  const css=await postcss([tailwind()]).process(await readFile("src/app/globals.css","utf8"),{from:"src/app/globals.css"});
  const bundle=await build({stdin:{contents:`import {createRoot} from "react-dom/client";
    import {WebsiteHeatmap} from "./src/components/dashboards/WebsiteHeatmap";
    createRoot(document.getElementById("root")).render(<WebsiteHeatmap/>);`,
    resolveDir:process.cwd(),loader:"tsx"},bundle:true,write:false,format:"iife",jsx:"automatic",outfile:"test.js",
    define:{"process.env.NODE_ENV":'"production"'}});
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  try{
    const page=await browser.newPage();
    let state="off";
    await page.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=="http://fixture.invalid")return route.abort();
      if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:'<div id="root"></div>'});
      if(url.pathname!=="/api/admin/website-heatmap")return route.abort();
      const q=url.searchParams;
      const key=(q.get("section")+"-"+q.get("device")) as keyof typeof labels;
      if(q.has("image"))return route.fulfill({contentType:"image/jpeg",body:await readFile("src/lib/metrics/website-snapshots/"+key+".jpg")});
      const cells=Array(q.get("device")==="mobile"?160:192).fill(1);
      cells[cells.length-1]=33;
      const total=cells.length+32;
      return route.fulfill({status:state==="error"?503:200,json:state==="ready"?{state,cells,total,targets:[{label:labels[key][1],count:total}],last:Date.now()-90000000,stale:true}:{state}});
    });
    await page.goto("http://fixture.invalid/");
    await page.addStyleTag({content:css.css});
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await expect(page.getByText(/Collection is off/)).toBeVisible();
    for(const [mode,message] of [["insufficient","Not enough data"],["error","Website data unavailable"],["ready","Stale"]]){
      state=mode;
      await page.getByLabel("Refresh heatmap").click();
      await expect(page.getByText(message)).toBeVisible();
    }
    for(const width of [390,1280]){
      await page.setViewportSize({width,height:850});
      for(const key of Object.keys(labels)){
        const [section,device]=key.split("-");
        await page.getByLabel("Website section").selectOption(section);
        await page.getByLabel("Device").selectOption(device);
        const img=page.locator("img");
        await expect(img).toHaveAttribute("src",new RegExp("section="+section+"&device="+device));
        await img.evaluate((im:HTMLImageElement)=>im.decode());
        const cell=page.locator('[title$="33 clicks"]');
        const canvas=page.locator("canvas");
        await expect(canvas).toHaveAttribute("width",device==="mobile"?"128":"256");
        const [low,high]=await canvas.evaluate((c:HTMLCanvasElement)=>{
          const ctx=c.getContext("2d")!;
          return [ctx.getImageData(8,8,1,1).data[3],ctx.getImageData(c.width-8,c.height-8,1,1).data[3]];
        });
        assert.ok(low<12 && high>190);
        await page.getByLabel("Density overlay").uncheck();
        await expect(canvas).toBeHidden();
        await page.getByLabel("Density overlay").check();
        await expect(canvas).toBeVisible();
        const rect=await img.boundingBox(),last=await cell.boundingBox();
        assert.ok(rect && last && rect.width>100);
        assert.ok(Math.abs(rect.x+rect.width-last.x-last.width)<1 && Math.abs(rect.y+rect.height-last.y-last.height)<1);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
    }
    console.log("20 layouts and off, insufficient, error, stale states passed");
  }finally{await browser.close()}
}
void main();
