import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";

const source=readFileSync("src/app/(dashboard)/admin/workspace/marketing/social/learning/page.tsx","utf8");
const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
test("Social learning: staff gate precedes reads, empty sources never render pretend rates",async()=>{
  let authorized=false, reads=0;
  const empty=async()=>{ reads++; return []; };
  const mocks:Record<string,unknown>={
    "@/lib/auth":{requireRole:async(role:string)=>{
      assert.equal(role,"admin");
      if(!authorized) throw Error("Forbidden");
      return {user:{id:"test",role:"admin"}};
    }},
    "@/lib/prisma":{prisma:{socialPost:{findMany:empty},auditLog:{findMany:empty}}},
    "@/lib/metrics/linkedin":{linkedinSnapshot:async()=>{reads++;return null}},
    "next/link":{default:"a"}
  };
  const require=createRequire(import.meta.url);
  const page={} as {default:(props:object)=>Promise<ReactElement>};
  new Function("require","exports",js)((id:string)=>mocks[id]??require(id),page);
  const render=()=>page.default({searchParams:Promise.resolve({})});
  await assert.rejects(render(),/Forbidden/);
  assert.equal(reads,0);
  authorized=true;
  const html=renderToStaticMarkup(await render());
  assert.match(html,/No verified windows/);
  assert.match(html,/Public activity unavailable/);
  assert.doesNotMatch(html,/0\.00%/);
});
