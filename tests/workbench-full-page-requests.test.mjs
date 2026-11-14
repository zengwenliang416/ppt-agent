import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { hash, readJson, writeJson } from '../skills/_shared/scripts/run-files.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { planLayoutVisual } from '../skills/ppt-imagegen/scripts/layout-visual.mjs';
import { canvasReview, approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { buildRunWorkbench } from '../skills/ppt/scripts/workbench.mjs';

const options={node_modules:process.env.PPT_AGENT_NODE_MODULES,font_file:process.env.PPT_AGENT_TEST_FONT};
const integration={skip:!options.font_file?'Explicit reference font and sharp required':false};
async function planned(t,preparePages=()=>{}){
  const c=await layoutFixture(t,preparePages);
  const preparation=await prepareLayoutCalibration(c.workspace,c.runId,system,options);
  const input={page_id:preparation.calibration.page_ids[0],attempt_id:'full-page-review',visual_direction:c.pages.find(p=>p.page_id===preparation.calibration.page_ids[0]).visual_plan.visual_direction,max_cost:1,
    capability:{model:'synthetic-full-page',qualities:['low','high'],highest_quality:'high',native_size:'1280x720',sizes:['1280x720'],cost_per_image:0.1,pricing_ref:'synthetic:test',evidence_ref:'synthetic:transport'},
    provider:{base_url:'https://example.invalid/v1',timeout_ms:2000}};
  return {...c,...await planLayoutVisual(c.workspace,c.runId,input,options)};
}
const approval=view=>({stage:view.stage,content_hash:view.content_hash,decision:'approve',checks:Object.fromEntries(view.checks.map(c=>[c.id,true])),accepted:[],choice:view.choices[0]?.id??null,note:'Synthetic request review only; no provider call.'});

test('full-page request review exposes the actual reference and binds authorization to its exact scope',integration,async t=>{
  const c=await planned(t),view=await canvasReview(c.workspace,c.runId,'requests',options);
  assert.equal(view.can_approve,true);
  assert.deepEqual(view.choices.map(x=>x.id),[c.job_hash]);
  assert.equal(view.images[0].file,c.job.reference_images[0].path);
  assert.equal(view.images[0].placeholder,true,'upload references never become output feedback targets');
  const details=view.blocks.find(x=>x.title==='待授权的生成请求').data[0];
  assert.deepEqual(details.参考图片,c.job.reference_images);
  assert.match(details.目标,/\/images\/edits$/);
  assert.match(details.完整请求.prompt,/为什么需要改变/);
  assert.deepEqual(details.完整请求,c.job.payload,'review shows the exact payload without presentation redaction');
  assert.equal(details.发送范围,'full-page-content-layout-and-reference-image');
  const workbench=await buildRunWorkbench(c.workspace,c.runId,options);
  const html=await fs.readFile(workbench.output,'utf8');
  assert(html.includes(c.job.reference_images[0].sha256));
  assert(html.includes('data:image/png;base64,'),'standalone material contains the reviewed reference pixels');
  await approveCanvasReview(c.workspace,c.runId,approval(view),options);
  const saved=await readJson(c.root,'workbench/execution-approvals/'+c.job_hash+'.json');
  assert.equal(saved.decision.job_hash,c.job_hash);
  assert.equal(saved.decision.data_scope,c.job.data_scope);
  await assert.rejects(fs.stat(path.join(c.root,'imagegen/layout/visual-jobs/'+c.job_hash+'/state.json')),{code:'ENOENT'});
});

test('changed reference bytes block review and stale authorization without sending or repairing pixels',integration,async t=>{
  const c=await planned(t),view=await canvasReview(c.workspace,c.runId,'requests',options);
  const file=path.join(c.root,c.job.reference_images[0].path);
  await fs.writeFile(file,'corrupted synthetic reference');
  const changed=await canvasReview(c.workspace,c.runId,'requests',options);
  assert.equal(changed.can_approve,false);
  assert(changed.blockers.includes('full-page-reference-image-changed'));
  await assert.rejects(approveCanvasReview(c.workspace,c.runId,approval(view),options));
  await assert.rejects(fs.stat(path.join(c.root,'workbench/execution-approvals/'+c.job_hash+'.json')),{code:'ENOENT'});
  assert.equal(await fs.readFile(file,'utf8'),'corrupted synthetic reference');
});

test('quoted path-like approved copy remains exact and does not break the request review JSON',integration,async t=>{
  const c=await planned(t,pages=>{for(const page of pages)page.copy.body='合成示例路径 /Users/synthetic/report.pdf，原文包含 "引号" 与 72 次。';});
  const view=await canvasReview(c.workspace,c.runId,'requests',options);
  assert.equal(view.can_approve,true,JSON.stringify(view.blockers));
  const request=view.blocks.find(x=>x.title==='待授权的生成请求').data[0].完整请求;
  assert.equal(request.prompt,c.job.payload.prompt);
  assert(request.prompt.includes('/Users/synthetic/report.pdf'),'explicit slide copy is not presentation-redacted');
});

test('old visual-layer jobs remain readable history and cannot receive full-page authorization',integration,async t=>{
  const c=await planned(t),legacy={...c.job,data_scope:'visual-prompt-only-no-attachments'};
  delete legacy.pipeline_contract;delete legacy.reference_images;
  const id=hash(legacy);
  await writeJson(c.root,'imagegen/layout/visual-jobs/'+id+'/job.json',legacy);
  const view=await canvasReview(c.workspace,c.runId,'requests',options);
  assert.equal(view.can_approve,true,'an independent new request remains reviewable');
  assert.deepEqual(view.choices.map(x=>x.id),[c.job_hash]);
  assert(view.blocks.find(x=>x.title==='历史生成请求（不能执行）').data.some(x=>x.编号===id));
  await assert.rejects(approveCanvasReview(c.workspace,c.runId,{...approval(view),choice:id},options),/canvas-selection-required/);
  assert.deepEqual(await readJson(c.root,'imagegen/layout/visual-jobs/'+id+'/job.json'),legacy);
});
