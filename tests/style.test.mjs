import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setup } from './fixtures/material.mjs';
import { layoutFixture, system } from './fixtures/layout.mjs';
import { styleQuestion, planStyles, executeStyleCandidate, reviewStyles, styleSnapshot, styleChecks, currentStylePlan } from '../skills/ppt-imagegen/scripts/style-preview.mjs';
import { approveStyle, validateStyleLock } from '../skills/ppt-imagegen/scripts/style-lock.mjs';
import { buildMaterialPack, validateMaterialFreeze } from '../skills/ppt-content/scripts/material-pack.mjs';
import { inspectCheckpoint } from '../skills/ppt/scripts/checkpoint.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { planLayoutVisual } from '../skills/ppt-imagegen/scripts/layout-visual.mjs';
import { validateStyleSystem } from '../skills/ppt-imagegen/scripts/layout-tokens.mjs';
import { loadImageDecoder } from '../skills/ppt-imagegen/scripts/images-provider.mjs';
import { canvasReview, approveCanvasReview } from '../skills/ppt/scripts/canvas-review.mjs';
import { reviseStyleDraft } from '../skills/ppt-imagegen/scripts/style-draft-revision.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { withRuntime } from '../skills/_shared/scripts/runtime-context.mjs';

const integration = { skip: !process.env.PPT_AGENT_NODE_MODULES || !process.env.PPT_AGENT_TEST_FONT ? 'Explicit Sharp and font required' : false };

test('native canvas approves selected style without an independent HTML review',integration,async t=>{
  const c=await setup(t,false),g=await generated(c,t);
  await fs.unlink(path.join(c.root,'imagegen/style/reviews/'+g.review.snapshot_hash+'/index.html'));
  const v=await canvasReview(c.workspace,c.runId,'style',options);assert(v.can_approve,JSON.stringify(v.blockers));
  await approveCanvasReview(c.workspace,c.runId,{stage:'style',content_hash:v.content_hash,decision:'approve',checks:Object.fromEntries(v.checks.map(c=>[c.id,true])),accepted:[],choice:'editorial',note:'Synthetic user observations across four candidates'},options);
  assert.equal((await validateStyleLock(c.workspace,c.runId,options)).valid,true);
  await assert.rejects(fs.stat(path.join(c.root,'imagegen/style/reviews/'+g.review.snapshot_hash+'/index.html')),{code:'ENOENT'});
});
const options = { node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: process.env.PPT_AGENT_TEST_FONT,
  env: { PPT_AGENT_IMAGE_API_KEY: 'synthetic-test-value' } };
const decision = (scope, fields) => ({ scope, approved_by: 'user', decision: 'approve', approved_at: new Date().toISOString(),
  user_message_ref: 'synthetic:test-not-real-user-approval', ...fields });
const input = () => ({ answers: { tone: '专业克制', density: '适中', imagery: '给出不同方案' }, user_message_ref: 'synthetic:preferences',
  sample: { title: 'Synthetic sample', body: 'Same content across candidates; not real business data.' },
  provider: { base_url: 'https://example.invalid/v1' }, max_cost: 1,
  capability: { model: 'synthetic-style', qualities: ['low'], native_size: '640x360', sizes: ['640x360'],
    cost_per_image: 0.1, pricing_ref: 'synthetic:price', evidence_ref: 'synthetic:capability' },
  candidates: ['editorial', 'photographic', 'diagram', 'illustrated'].map((name, i) => ({ candidate_id: name, name,
    rationale: 'Synthetic comparison ' + name, composition: ['Asymmetric editorial columns', 'Single photographic focus', 'Central diagram with branches', 'Full illustration with caption'][i],
    imagery: ['Paper textures', 'Realistic architecture', 'Geometric geometry', 'Hand painted forms'][i], density: 'medium',
    allowed: ['Independent decorative visuals'], forbidden: ['Unrequested logos'], system: structuredClone(system) })) });

test('unapproved style revision validates before replacement and preserves the original plan', async t => {
  const c = await setup(t, false), old = input();
  const plan = await planStyles(c.workspace, c.runId, old);
  const next = input(); next.candidates[0].composition = 'Typography-first asymmetrical magazine';
  const auth = decision('style-draft-revision', { previous_plan_hash: plan.plan_hash, input_hash: hash(next) });
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,{...auth,previous_plan_hash:'stale'}),/stale-style-revision/);
  const invalid = structuredClone(next); invalid.candidates.pop();
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,invalid,{...auth,input_hash:hash(invalid)}),/four-to-six/);
  assert.equal(hash(JSON.parse(await fs.readFile(path.join(c.root,'imagegen/style/plan.json')))),plan.plan_hash);
  const result = await reviseStyleDraft(c.workspace,c.runId,next,auth);
  assert.equal(result.provider_requests,0);
  assert.equal(hash(JSON.parse(await fs.readFile(path.join(c.root,result.archived_style,'plan.json')))),plan.plan_hash);
  assert.equal(hash(JSON.parse(await fs.readFile(path.join(c.root,'imagegen/style/plan.json')))),result.plan_hash);
  await assert.rejects(fs.stat(path.join(c.root,'style-lock.json')),{code:'ENOENT'});
});

test('draft revision refuses approved styles and unsettled provider attempts', async t => {
  const c=await setup(t,false),old=input(),plan=await planStyles(c.workspace,c.runId,old);
  const next=input();next.candidates[0].composition='Different editorial hierarchy';
  const auth=decision('style-draft-revision',{previous_plan_hash:plan.plan_hash,input_hash:hash(next)});
  await fs.writeFile(path.join(c.root,'style-lock.json'),'{}');
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,auth),/downstream-revision/);
  await fs.unlink(path.join(c.root,'style-lock.json'));
  const folder=path.join(c.root,'imagegen/style/candidates/editorial');await fs.mkdir(folder,{recursive:true});
  await fs.writeFile(path.join(folder,'state.json'),JSON.stringify({status:'dispatched'}));
  await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,auth),/unsettled-style-attempt/);
  assert.equal(hash(JSON.parse(await fs.readFile(path.join(c.root,'imagegen/style/plan.json')))),plan.plan_hash);
});

test('draft revision refuses existing staging or history targets without deleting foreign files', async t => {
  for (const kind of ['staging', 'history']) {
    const c=await setup(t,false),plan=await planStyles(c.workspace,c.runId,input());
    const next=input();next.candidates[0].composition='Preserve occupied revision target';
    const auth=decision('style-draft-revision',{previous_plan_hash:plan.plan_hash,input_hash:hash(next)});
    const target=path.join(c.root,kind==='staging'?'imagegen/.style-revision-'+hash(next):'imagegen/style-history/'+plan.plan_hash);
    await fs.mkdir(target,{recursive:true});await fs.writeFile(path.join(target,'keep.txt'),'Unrelated fixture work');
    await assert.rejects(reviseStyleDraft(c.workspace,c.runId,next,auth),/style-revision-target-exists/);
    assert.equal(await fs.readFile(path.join(target,'keep.txt'),'utf8'),'Unrelated fixture work');
    assert.equal(hash(JSON.parse(await fs.readFile(path.join(c.root,'imagegen/style/plan.json')))),plan.plan_hash);
    await assert.rejects(fs.stat(path.join(c.root,'style-lock.json')),{code:'ENOENT'});
  }
});

async function transport(t, { fail = false, same = false, fixture = false, mutate = null } = {}) {
  const sharp = loadImageDecoder(options.node_modules);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, fixture ? 'http://127.0.0.1:9999/v1/images/generations' : 'https://example.invalid/v1/images/generations');
    const payload = JSON.parse(init.body);
    assert.equal(payload.quality, 'low'); assert.equal(payload.n, 1); assert.equal(payload.size, '640x360');
    assert.match(payload.prompt, /Same content across candidates/);
    calls++;
    if (fail) throw new Error('private arbitrary provider text');
    if (mutate) await mutate();
    const png = await sharp({ create: { width: 640, height: 360, channels: 3,
      background: same ? '#555555' : ['#345678', '#873423', '#356745', '#bd8234'][calls - 1] } }).png().toBuffer();
    return new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { headers: { 'Content-Type': 'application/json' } });
  });
  return () => calls;
}
async function generated(c, t, settings = {}) {
  const calls = await transport(t, settings), request = input();
  if (settings.fixture) request.provider.base_url = 'http://127.0.0.1:9999/v1';
  const opts = { ...options, fixture: settings.fixture === true };
  const plan = await planStyles(c.workspace, c.runId, request, opts);
  const auth = decision('style-preview-execution', { plan_hash: plan.plan_hash, max_requests: 4, max_cost: 1,
    data_scope: 'shared-sample-and-style-directions-only-no-attachments' });
  for (const candidate of request.candidates) await executeStyleCandidate(c.workspace, c.runId, candidate.candidate_id, auth, opts);
  const review = await reviewStyles(c.workspace, c.runId, opts);
  const approve = decision('style', { approve_style: true, candidate_id: 'editorial', snapshot_hash: review.snapshot_hash,
    checks: Object.fromEntries(styleChecks.map(k => [k, { result: 'pass', evidence_ref: 'synthetic:not-real-visual-observation' }])) });
  return { calls, plan, auth, review, approve, request, opts };
}

test('selected-style material validation inherits request runtime when shell dependency is absent',integration,async t=>{
 const c=await setup(t,false),g=await generated(c,t);
 await approveStyle(c.workspace,c.runId,g.approve,options);
 await buildMaterialPack(c.workspace,c.runId,c.input);
 const before=process.env.PPT_AGENT_NODE_MODULES;delete process.env.PPT_AGENT_NODE_MODULES;
 try{
   const result=await withRuntime({node_modules:options.node_modules},()=>validateMaterialFreeze(c.workspace,c.runId));
   assert.equal(result.valid,true);assert.equal(process.env.PPT_AGENT_NODE_MODULES,undefined);
   await assert.rejects(withRuntime({node_modules:'/nonexistent/ppt-test-runtime'},()=>validateMaterialFreeze(c.workspace,c.runId)),/sharp-runtime-required/);
 }finally{if(before===undefined)delete process.env.PPT_AGENT_NODE_MODULES;else process.env.PPT_AGENT_NODE_MODULES=before;}
});

test('style questions use existing answers and offline plans need four distinct low-cost directions', async t => {
  const c = await setup(t, false);
  assert.equal((await styleQuestion(c.workspace, c.runId)).next_question.key, 'tone');
  assert.equal((await styleQuestion(c.workspace, c.runId, { tone: 'known' })).next_question.key, 'density');
  assert.equal((await styleQuestion(c.workspace, c.runId, input().answers)).next_question, null);
  const original = input();
  for (const mutate of [x => x.candidates.pop(), x => x.candidates[1].composition = x.candidates[0].composition,
    x => x.capability.cost_per_image = null, x => x.capability.qualities = ['high'], x => x.max_cost = 0.01,
    x => x.sample.title = 'Bearer private-value', x => x.candidates[0].system.font_sizes.body = 2]) {
    const bad = structuredClone(original); mutate(bad);
    await assert.rejects(planStyles(c.workspace, c.runId, bad));
  }
  const plan = await planStyles(c.workspace, c.runId, original);
  assert.equal(plan.provider_requests, 0);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'review-style-candidates');
  assert.equal((await planStyles(c.workspace, c.runId, original)).plan_hash, plan.plan_hash);
  await assert.rejects(planStyles(c.workspace, c.runId, { ...original, max_cost: 2 }), /already-exists/);
});

test('four generated candidates lock style, unblock materials, preserve history and reject downstream drift', integration, async t => {
  const c = await setup(t, false);
  assert((await buildMaterialPack(c.workspace, c.runId, c.input)).blockers.includes('style-approval-required'));
  const g = await generated(c, t);
  assert.equal(g.calls(), 4);
  assert.equal(g.review.ready_count, 4);
  assert.equal((await executeStyleCandidate(c.workspace, c.runId, 'editorial', g.auth, options)).reused, true);
  assert.equal(g.calls(), 4);
  await assert.rejects(approveStyle(c.workspace, c.runId, { ...g.approve, checks: {} }, options), /observations/);
  await assert.rejects(approveStyle(c.workspace, c.runId, { ...g.approve, borrowed_traits: ['photography'] }, options), /mixed-style-preview-required/);
  const locked = await approveStyle(c.workspace, c.runId, g.approve, options);
  assert.equal((await validateStyleLock(c.workspace, c.runId, options)).style_lock_hash, locked.style_lock_hash);
  assert.equal((await approveStyle(c.workspace, c.runId, g.approve, options)).valid, true);
  assert.equal((await styleQuestion(c.workspace, c.runId)).status, 'style_locked');
  const material = await buildMaterialPack(c.workspace, c.runId, c.input);
  assert.equal(material.status, 'material_frozen');
  assert.equal((await validateMaterialFreeze(c.workspace, c.runId)).valid, true);
  const pack = JSON.parse(await fs.readFile(path.join(c.root, 'materials/material-pack.json')));
  assert.equal(pack.style.mode, 'selected'); assert.equal(pack.style.hash, locked.style_lock_hash);
  assert.throws(() => validateStyleSystem(pack.style, { ...system, gap: 24 }), /differs-from-style-lock/);
  await assert.rejects(planStyles(c.workspace, c.runId, input()), /downstream-revision/);
  await fs.writeFile(locked.master, 'corrupt');
  await assert.rejects(validateMaterialFreeze(c.workspace, c.runId), /style-master-or-guide-changed/);
  assert.equal((await inspectCheckpoint(c.workspace, c.runId)).next_step, 'validate-style-lock');
});

test('style choice supplies layout tokens and locked visual rules to layout requests', integration, async t => {
  let selected;
  const c = await layoutFixture(t, () => {}, async c => {
    const g = await generated(c, t);
    selected = await approveStyle(c.workspace, c.runId, g.approve, options);
  });
  await assert.rejects(prepareLayoutCalibration(c.workspace, c.runId, { ...system, margin: 60 }, options), /differs-from-style-lock/);
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, selected.system, options);
  const plan = JSON.parse(await fs.readFile(path.join(c.root, 'imagegen/layout/preparation', prepared.plan_hash, 'manifest.json'))).plan;
  assert.equal(plan.style_direction.candidate_id, 'editorial');
  const job = await planLayoutVisual(c.workspace, c.runId, { page_id: prepared.calibration.page_ids[0], attempt_id: 'first',
    visual_direction: 'Synthetic quiet background', max_cost: 1, capability: input().capability, provider: input().provider }, options);
  const styleLine=job.job.payload.prompt.split(/\r?\n/).find(line=>line.startsWith('Approved visual style rules '));
  const rules=JSON.parse(styleLine.slice(styleLine.indexOf(': ')+2));
  assert.equal(rules.composition,plan.style_direction.composition);
  assert.equal(rules.imagery,plan.style_direction.imagery);
  assert.equal(Object.hasOwn(rules,'system'),false,'reference font system is not a final model typography rule');
});

test('known fixtures and byte-identical style candidates cannot be approved', integration, async t => {
  const c = await setup(t, false), g = await generated(c, t, { fixture: true });
  await assert.rejects(approveStyle(c.workspace, c.runId, g.approve, options), /all-real-style-candidates-required/);
  t.mock.restoreAll();
  const d = await setup(t, false), h = await generated(d, t, { same: true });
  await assert.rejects(approveStyle(d.workspace, d.runId, h.approve, options), /duplicate-style-candidate-images/);
});

test('uncertain request is persisted, secrets are not recorded, and the candidate cannot auto retry', integration, async t => {
  const c = await setup(t, false), calls = await transport(t, { fail: true });
  const plan = await planStyles(c.workspace, c.runId, input());
  const auth = decision('style-preview-execution', { plan_hash: plan.plan_hash, max_requests: 4, max_cost: 1,
    data_scope: 'shared-sample-and-style-directions-only-no-attachments' });
  await assert.rejects(executeStyleCandidate(c.workspace, c.runId, 'editorial', {}, options), /authorization/);
  assert.equal(calls(), 0);
  await assert.rejects(executeStyleCandidate(c.workspace, c.runId, 'editorial', auth, options), /provider-transport-uncertain/);
  await assert.rejects(executeStyleCandidate(c.workspace, c.runId, 'editorial', auth, options), /no-auto-retry/);
  const state = await fs.readFile(path.join(c.root, 'imagegen/style/candidates/editorial/state.json'), 'utf8');
  assert(!state.includes('private arbitrary')); assert.equal(calls(), 1);
});

test('decoder upgrades preserve original provenance while retained bytes and approvals are revalidated', integration, async t => {
  const c=await setup(t,false),g=await generated(c,t);
  const locked=await approveStyle(c.workspace,c.runId,g.approve,options);
  const file=path.join(c.root,'imagegen/style/candidates/editorial/receipt.json');
  const original=await fs.readFile(file);
  const sharp=loadImageDecoder(options.node_modules),version=sharp.versions.sharp;
  try {
    sharp.versions.sharp='verification-runtime-upgrade';
    assert.equal((await validateStyleLock(c.workspace,c.runId,options)).style_lock_hash,locked.style_lock_hash);
    assert((await fs.readFile(file)).equals(original),'historical decoder provenance must not be rewritten');
  } finally { sharp.versions.sharp=version; }
});

test('review HTML, candidate pixels and approval history tampering invalidate style', integration, async t => {
  const c = await setup(t, false), g = await generated(c, t);
  const original = await fs.readFile(g.review.review);
  await fs.writeFile(g.review.review, '<p>tampered</p>');
  await assert.rejects(approveStyle(c.workspace, c.runId, g.approve, options), /html-changed/);
  await assert.rejects(reviewStyles(c.workspace, c.runId, options), /review-evidence-changed/);
  await fs.writeFile(g.review.review, original);
  const locked = await approveStyle(c.workspace, c.runId, g.approve, options);
  const history = path.join(c.root, 'imagegen/style/approvals', locked.style_lock_hash + '.json');
  const bytes = await fs.readFile(history); await fs.writeFile(history, '{}');
  await assert.rejects(validateStyleLock(c.workspace, c.runId, options), /history-changed/);
  await fs.writeFile(history, bytes);
  await fs.writeFile(path.join(c.root, 'imagegen/style/candidates/diagram/image.png'), 'bad');
  await assert.rejects(styleSnapshot(c.workspace, c.runId, options), /evidence-changed/);
});

test('upstream mutation during generation blocks success and cannot resend the same candidate', integration, async t => {
  const c = await setup(t, false);
  const requirementFile = path.join(c.root, 'requirements-lock.json');
  const original = await fs.readFile(requirementFile);
  const calls = await transport(t, { mutate: () => fs.writeFile(requirementFile, '{}') });
  const plan = await planStyles(c.workspace, c.runId, input());
  const auth = decision('style-preview-execution', { plan_hash: plan.plan_hash, max_requests: 4, max_cost: 1,
    data_scope: 'shared-sample-and-style-directions-only-no-attachments' });
  await assert.rejects(executeStyleCandidate(c.workspace, c.runId, 'editorial', auth, options));
  await fs.writeFile(requirementFile, original);
  await assert.rejects(executeStyleCandidate(c.workspace, c.runId, 'editorial', auth, options), /no-auto-retry/);
  assert.equal(calls(), 1);
  assert.equal((await styleSnapshot(c.workspace, c.runId, options)).snapshot.candidates[0].status, 'requires-review');
});

test('native canvas authorizes an exact prepared style request without executing provider calls',async t=>{
 const c=await setup(t,false);await buildMaterialPack(c.workspace,c.runId,c.input);
 const planned=await planStyles(c.workspace,c.runId,input());
 const v=await canvasReview(c.workspace,c.runId,'style-requests');assert(v.can_approve,JSON.stringify(v.blockers));assert.equal(v.choices.length,1);
 const decision={stage:'style-requests',content_hash:v.content_hash,decision:'approve',checks:Object.fromEntries(v.checks.map(c=>[c.id,true])),accepted:[],choice:v.choices[0].id,note:'Synthetic exact request authorization'};
 const approved=await approveCanvasReview(c.workspace,c.runId,decision);assert.equal(approved.result.provider_requests,0);
 const record=JSON.parse(await fs.readFile(path.join(c.root,approved.result.file),'utf8'));assert.equal(record.decision.plan_hash,planned.plan_hash);
 assert.equal(record.decision.scope,'style-preview-execution');assert.equal((await canvasReview(c.workspace,c.runId,'style-requests')).choices.length,0);
});

test('token-priced style batch binds count and explicit acceptance, normalizes near aspect, preserves originals and resumes without rebilling',async t=>{
 const c=await setup(t,false),request=input();request.capability.pricing_status='unknown';request.capability.cost_per_image=null;request.max_cost=null;
 const planned=await planStyles(c.workspace,c.runId,request),plan=JSON.parse(await fs.readFile(path.join(c.root,'imagegen/style/plan.json'),'utf8'));
 assert.equal(plan.estimated_cost,null);assert.equal(plan.max_cost,null);assert.equal(plan.max_requests,4);assert.equal(plan.pricing_status,'unknown');
 const authorizationView=await canvasReview(c.workspace,c.runId,'style-requests');assert(authorizationView.checks.some(x=>x.id==='unknown-cost'));
 const recorded=await approveCanvasReview(c.workspace,c.runId,{stage:'style-requests',content_hash:authorizationView.content_hash,decision:'approve',checks:Object.fromEntries(authorizationView.checks.map(x=>[x.id,true])),accepted:[],choice:authorizationView.choices[0].id,note:'Synthetic consent to exact four token-priced style requests'});
 assert.equal(JSON.parse(await fs.readFile(path.join(c.root,recorded.result.file),'utf8')).decision.acknowledge_unknown_cost,true);
 let calls=0;const sharp=loadImageDecoder(options.node_modules);
 t.mock.method(globalThis,'fetch',async()=>{calls++;const png=await sharp({create:{width:1672,height:941,channels:3,background:['#334466','#664433','#336644','#663344'][calls-1]}}).png().toBuffer();return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{headers:{'Content-Type':'application/json'}});});
 const auth=decision('style-preview-execution',{plan_hash:planned.plan_hash,max_requests:4,max_cost:null,data_scope:plan.data_scope});
 await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'editorial',auth,options),/unknown-style-cost-acknowledgement/);assert.equal(calls,0);
 auth.acknowledge_unknown_cost=true;
 for(const candidate of request.candidates)await executeStyleCandidate(c.workspace,c.runId,candidate.candidate_id,auth,options);
 const view=await styleSnapshot(c.workspace,c.runId,options);assert(view.snapshot.candidates.every(x=>x.status==='ready'));
 const normalized=view.snapshot.candidates[0].normalization;assert.deepEqual(normalized.source_dimensions,{width:1672,height:941});assert.deepEqual(normalized.normalized_dimensions,{width:640,height:360});
 const again=await executeStyleCandidate(c.workspace,c.runId,'editorial',auth,options);assert.equal(again.provider_requests,0);assert.equal(calls,4);
 const receiptFile=path.join(c.root,'imagegen/style/candidates/editorial/receipt.json');const receipt=JSON.parse(await fs.readFile(receiptFile,'utf8'));receipt.normalization.source_dimensions.width=1673;await fs.writeFile(receiptFile,JSON.stringify(receipt));
 await assert.rejects(styleSnapshot(c.workspace,c.runId,options),/evidence-changed/);
});

test('large aspect mismatch retains original and never repeats the dispatched style request',async t=>{
 const c=await setup(t,false),request=input(),planned=await planStyles(c.workspace,c.runId,request);let calls=0;
 const png=await loadImageDecoder(options.node_modules)({create:{width:400,height:400,channels:3,background:'#667788'}}).png().toBuffer();
 t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{headers:{'Content-Type':'application/json'}});});
 const auth=decision('style-preview-execution',{plan_hash:planned.plan_hash,max_requests:4,max_cost:1,data_scope:'shared-sample-and-style-directions-only-no-attachments'});
 await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'editorial',auth,options),/provider-image-not-16x9/);
 assert((await fs.readFile(path.join(c.root,'imagegen/style/candidates/editorial/original-image.bin'))).equals(png));
 await assert.rejects(executeStyleCandidate(c.workspace,c.runId,'editorial',auth,options),/no-auto-retry/);assert.equal(calls,1);
});


test('historical successful style code fingerprints remain readable while old unexecuted requests cannot dispatch', integration, async t => {
  const c=await setup(t,false),g=await generated(c,t);
  const planFile=path.join(c.root,'imagegen/style/plan.json'), plan=JSON.parse(await fs.readFile(planFile));
  plan.code['images-provider.mjs']='a'.repeat(64);
  const planHash=hash(plan);await fs.writeFile(planFile,JSON.stringify(plan));
  for(const candidate of plan.candidates){
    const folder=path.join(c.root,'imagegen/style/candidates',candidate.direction.candidate_id);
    const read=async name=>JSON.parse(await fs.readFile(path.join(folder,name+'.json')));
    const auth=await read('authorization'),receipt=await read('receipt'),state=await read('state');
    auth.plan_hash=planHash;receipt.plan_hash=planHash;receipt.authorization_hash=hash(auth);
    state.plan_hash=planHash;state.authorization_hash=hash(auth);state.receipt_hash=hash(receipt);
    for(const [name,value] of Object.entries({authorization:auth,receipt,state}))await fs.writeFile(path.join(folder,name+'.json'),JSON.stringify(value));
  }
  const historical=await currentStylePlan(c.workspace,c.runId);assert.equal(historical.plan_hash,planHash);
  const review=await reviewStyles(c.workspace,c.runId,g.opts);
  await approveStyle(c.workspace,c.runId,{...g.approve,snapshot_hash:review.snapshot_hash},g.opts);
  assert.equal((await validateStyleLock(c.workspace,c.runId,g.opts)).valid,true);
  assert.equal(g.calls(),4);
  const pending=await setup(t,false), fresh=await planStyles(pending.workspace,pending.runId,input());
  const file=path.join(pending.root,'imagegen/style/plan.json'),old=JSON.parse(await fs.readFile(file));
  old.code['images-provider.mjs']='b'.repeat(64);await fs.writeFile(file,JSON.stringify(old));
  assert.equal((await currentStylePlan(pending.workspace,pending.runId)).plan_hash,hash(old));
  await assert.rejects(executeStyleCandidate(pending.workspace,pending.runId,'editorial',decision('style-preview-execution',{
    plan_hash:hash(old),max_requests:4,max_cost:1,data_scope:old.data_scope}),options),/style-execution-code-changed-replan-required/);
  assert.equal(g.calls(),4);
});
