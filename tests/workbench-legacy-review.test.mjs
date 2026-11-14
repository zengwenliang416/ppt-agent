import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { hash, readJson, writeJson } from '../skills/_shared/scripts/run-files.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { workbenchSnapshot } from '../skills/ppt/scripts/workbench-model.mjs';
import { canvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';

const options={node_modules:process.env.PPT_AGENT_NODE_MODULES,font_file:process.env.PPT_AGENT_TEST_FONT};
const integration={skip:!options.font_file?'Explicit reference font and sharp required':false};
const bytesHash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

// All files below belong to a temporary engineering Run. This deliberately
// constructs saved historical artifacts; no production Run is read or migrated.
async function historical(t){
  const c=await layoutFixture(t),prepared=await prepareLayoutCalibration(c.workspace,c.runId,system,options);
  const oldBase='imagegen/layout/preparation/'+prepared.plan_hash;
  const original=await readJson(c.root,oldBase+'/manifest.json'),manifest=structuredClone(original);
  delete manifest.plan.pipeline_contract;
  const planHash=hash(manifest.plan),base='imagegen/layout/preparation/'+planHash;
  await fs.cp(path.join(c.root,oldBase),path.join(c.root,base),{recursive:true});
  for(const p of manifest.pages)for(const key of Object.keys(p.files))p.files[key]=p.files[key].replace(oldBase,base);
  await writeJson(c.root,base+'/manifest.json',manifest);
  const state=await readJson(c.root,'imagegen/layout/layout-workflow-state.json');
  await writeJson(c.root,'imagegen/layout/layout-workflow-state.json',{...state,plan_hash:planHash,manifest_hash:hash(manifest)});
  const pageId=manifest.pages[0].page_id,require=createRequire(path.join(options.node_modules,'.legacy-review.cjs')),sharp=require('sharp');
  const pixels=await sharp({create:{width:1280,height:720,channels:3,background:'#957fba'}}).png().toBuffer();
  const basis={page_id:pageId,fixture:true,contract:'synthetic-old-overlay'},compositionHash=hash(basis);
  const folder='imagegen/layout/compositions/'+compositionHash;
  const composition={schema_version:1,page_id:pageId,basis,composition_hash:compositionHash,hashes:{composite:bytesHash(pixels)}};
  await writeJson(c.root,folder+'/manifest.json',composition);await fs.writeFile(path.join(c.root,folder,'composite.png'),pixels);
  await writeJson(c.root,'imagegen/layout/composition-state.json',{schema_version:1,pages:{[pageId]:{composition_hash:compositionHash,manifest_hash:hash(composition)}}});
  return {...c,pageId,compositionHash,compositeFile:folder+'/composite.png',imageHash:bytesHash(pixels),preparationHash:planHash};
}
async function fingerprints(root){
  const entries={};
  async function visit(folder){for(const name of(await fs.readdir(folder)).sort()){const file=path.join(folder,name),stat=await fs.lstat(file);if(stat.isDirectory())await visit(file);else if(stat.isFile())entries[path.relative(root,file)]=bytesHash(await fs.readFile(file));}}
  await visit(root);return entries;
}

test('historical full-page boundary is read-only, and saved old pixels remain visible and markable without becoming approvable',integration,async t=>{
  const c=await historical(t),before=await fingerprints(c.root);
  const checkpoint=await inspectCheckpoint(c.workspace,c.runId,options);
  assert.equal(checkpoint.stage,'generation-contract');assert.equal(checkpoint.valid,false);assert.equal(checkpoint.automatic_migration,false);
  assert.equal(checkpoint.historical_preparation_hash,c.preparationHash);
  const snapshot=await workbenchSnapshot(c.workspace,c.runId),view=await canvasReview(c.workspace,c.runId,'layout',options);
  assert.equal(snapshot.media['layout:'+c.pageId].legacy,true);
  assert.equal(view.can_approve,false);assert(view.blockers.includes('full-page-contract-mismatch-replan-required'));
  const shown=view.images.find(p=>p.page_id===c.pageId);assert.equal(shown.file,c.compositeFile);assert.notEqual(shown.placeholder,true);assert.match(shown.note,/历史图片/);
  assert(view.images.some(p=>p.placeholder===true));
  assert.deepEqual(await fingerprints(c.root),before,'checkpoint and review do not change historical artifacts or approvals');
  const built=await buildRunWorkbench(c.workspace,c.runId,options);
  const {chromium}=createRequire(path.join(options.node_modules,'.legacy-review-browser.cjs'))('playwright');
  const browser=await chromium.launch({headless:true,channel:process.env.PPT_AGENT_TEST_BROWSER_CHANNEL??'chrome'});t.after(()=>browser.close());
  const context=await browser.newContext({viewport:{width:1440,height:1000},offline:true}),page=await context.newPage(),errors=[],network=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url());});
  await page.goto(pathToFileURL(built.output).href);
  await page.locator('.image-slot[data-stage="layout"][data-page-id="'+c.pageId+'"]').click();await page.locator('#canvas-review').waitFor();
  assert.match(await page.locator('.canvas-page-view figcaption').innerText(),/历史合成结果/);
  assert.equal(await page.locator('#canvas-image-mark').isVisible(),true);assert.equal(await page.locator('[data-approve]').isDisabled(),true);
  await page.locator('#canvas-image-mark').click();await page.locator('#mark-content img').evaluate(image=>image.decode());
  const rect=await page.locator('#mark-content').boundingBox();
  await page.mouse.move(rect.x+rect.width*.1,rect.y+rect.height*.1);await page.mouse.down();await page.mouse.move(rect.x+rect.width*.4,rect.y+rect.height*.4);await page.mouse.up();
  await page.locator('#mark-comment').fill('工程测试：只针对已保存旧图提出意见，不批准新合同');
  await page.locator('#mark-done').click();await page.locator('#mark-dialog').waitFor({state:'hidden'});
  const state=JSON.parse(await page.locator('#workbench-session-state').textContent());
  assert.equal(state.submission.operation.type,'feedback-marks');assert.equal(state.submission.operation.input.marks[0].image_hash,c.imageHash);
  assert.equal(state.submission.operation.input.marks[0].page_id,c.pageId);
  const after=await fingerprints(c.root);for(const [file,digest]of Object.entries(before))assert.equal(after[file],digest);
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
});

test('historical display rejects changed saved pixels instead of relabeling or repairing them',integration,async t=>{
  const c=await historical(t),file=path.join(c.root,c.compositeFile);await fs.writeFile(file,'synthetic-corrupt-old-image');
  const before=await fingerprints(c.root);await assert.rejects(workbenchSnapshot(c.workspace,c.runId),/workbench-artifact-hash-mismatch/);
  const view=await canvasReview(c.workspace,c.runId,'layout',options);
  assert.equal(view.can_approve,false);assert(view.blockers.includes('workbench-artifact-hash-mismatch'));
  assert(!view.images.some(p=>p.file===c.compositeFile));assert.deepEqual(await fingerprints(c.root),before);
});
