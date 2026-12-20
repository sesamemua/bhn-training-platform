import {test} from "node:test";
import assert from "node:assert/strict";
import {progress} from "../../src/lib/metrics/system-health";

test("staging only reports changes to observed sign-in options",()=>{
  const title="<span>BioHubNet</span> <span>Training Platform</span>";
  const first=progress(title+" Sign in<script>Create an account</script>",null,1);
  assert.equal(first.changed,null);
  assert.deepEqual(first.visible,["Sign in"]);
  const next=progress(title+" Create an account",first,2);
  assert.deepEqual(next.added,["Create an account"]);
  assert.deepEqual(next.removed,["Sign in"]);
  assert.equal(progress(title+" Create an account",next,3).changed,2);
  assert.throws(()=>progress("Unavailable",next,4));
});
