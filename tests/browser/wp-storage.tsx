import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {build} from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import {chromium,expect} from "@playwright/test";

async function main(){
  const css=await postcss([tailwind()]).process(await readFile("src/app/globals.css","utf8"),{from:"src/app/globals.css"});
  const bundle=await build({stdin:{contents:`import {createRoot} from "react-dom/client";
    import {WordPressStorage} from "./src/components/dashboards/WordPressStorage";
    createRoot(document.getElementById("root")).render(<WordPressStorage/>);`,
    resolveDir:process.cwd(),loader:"tsx"},bundle:true,write:false,format:"iife",jsx:"automatic",outfile:"test.js",
    define:{"process.env.NODE_ENV":'"production"'}});
  assert.doesNotMatch(bundle.outputFiles[0].text,/X-BHN-Signature|bhn-storage-v1\.key|bhn-ops-storage\.php/);
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  try{
    const page=await browser.newPage();
    const sample={v:1,sampledAt:Math.floor(Date.now()/1000),totalBytes:63160975360,usedBytes:41494409216,availableBytes:18993737728,
      totalInodes:100,freeInodes:75,backwpupBytes:25233690624,rollbackBytes:null,otherBackupBytes:null,archiveCount:5,
      newestArchiveBytes:5288526848,newestArchiveAt:null};
    let mode="Warning";
    await page.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!=="http://fixture.invalid")return route.abort();
      if(url.pathname==="/")return route.fulfill({contentType:"text/html",body:'<div id="root"></div>'});
      if(url.pathname!=="/api/admin/wp-storage")return route.abort();
      const current={...sample};
      if(mode==="Stale"){current.sampledAt-=910;current.newestArchiveBytes=0}
      if(mode==="Critical")current.availableBytes=4000000000;
      return route.fulfill({json:{checked:Date.now(),sample:current,failed:mode==="Check failed"}});
    });
    for(const width of [375,1280]){
      await page.setViewportSize({width,height:760});
      for(mode of ["Warning","Stale","Critical","Check failed"]){
        await page.goto("http://fixture.invalid/");
        await page.addStyleTag({content:css.css});
        await page.addScriptTag({content:bundle.outputFiles[0].text});
        await expect(page.getByRole("status")).toHaveText(mode);
        if(mode==="Warning")await expect(page.getByText(/3 more backups/)).toBeVisible();
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      }
    }
    console.log("8 storage layouts passed");
  }finally{await browser.close()}
}
void main();
