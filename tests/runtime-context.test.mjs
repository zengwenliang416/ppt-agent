import test from 'node:test';
import assert from 'node:assert/strict';
import { withRuntime, runtimeNodeModules } from '../skills/_shared/scripts/runtime-context.mjs';

test('concurrent workbench requests preserve their decoder dependency without mutating process env',async()=>{
 const before=process.env.PPT_AGENT_NODE_MODULES;
 const results=await Promise.all(['one','two'].map(node_modules=>withRuntime({node_modules},async()=>{
   await new Promise(resolve=>setTimeout(resolve,5));return runtimeNodeModules();
 })));
 assert.deepEqual(results,['one','two']);assert.equal(process.env.PPT_AGENT_NODE_MODULES,before);
});
