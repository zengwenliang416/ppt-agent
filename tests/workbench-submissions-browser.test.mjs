import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { renderWorkbench } from '../skills/_shared/scripts/render-workbench.mjs';
import { hash } from '../skills/_shared/scripts/run-files.mjs';
import { materialIdentity } from '../skills/ppt/scripts/workbench-material.mjs';
import { canvasDecisionContext } from '../skills/ppt/scripts/canvas-review.mjs';

const modules = process.env.PPT_AGENT_NODE_MODULES ?? path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
const { chromium } = createRequire(path.join(modules, '.submission-browser.cjs'))('playwright');
const snapshot = hash({ synthetic: 'submission-browser' });
const requestHash = hash({ synthetic: 'style-generation-request' });
const styleChecks = ['meaningful_difference', 'audience_fit', 'palette_and_typography', 'composition_and_imagery', 'readability'];
const titles = { research: '研究与需求', materials: '资料与素材', style: '风格选择', 'style-requests': '风格候选生成请求', requests: '页面生成请求' };
const contentHash = stage => hash({ synthetic: 'review', stage });
const copy = value => structuredClone(value);
const submissions = state => [state.submission, ...(state.submissions ?? [])].filter(Boolean);
const observed = async page => JSON.parse(await page.locator('#workbench-session-state').textContent());

function review(stage, extra = {}) {
  const execution = stage.endsWith('requests'), kind = execution ? 'execution' : stage;
  return {
    stage, phase: stage, title: titles[stage], content_hash: contentHash(stage),
    blocks: [{ title: '合成浏览器测试材料', data: '仅测试交互，不是用户作品或实际 Provider 结果。' }],
    images: [], checks: (stage === 'style' ? styleChecks : [execution ? 'execution' : stage]).map(id => ({ id, label: id })),
    choices: stage === 'style' ? [{ id: 'direction-a', label: 'A · 合成工程图谱' }] : stage === 'style-requests' ? [{ id: requestHash, label: '合成风格候选请求' }] : [],
    accept: [], limitations: null, locked: false, blockers: [], approval_blocked: false, can_approve: true, feedback: [],
    decision_context: canvasDecisionContext(kind), ...extra,
  };
}

function submission(stage, extra = {}) {
  return {
    id: crypto.randomUUID(), operation: {
      schema_version: 1, run_id: 'synthetic-submissions', base_snapshot_hash: snapshot, actor: 'user',
      type: 'approve-review', submitted_at: '2026-10-28T12:34:56.000Z',
      input: { stage, content_hash: contentHash(stage), decision: 'approve', checks: { [stage]: true }, accepted: [], choice: null, note: '合成明确提交' },
      ...extra,
    },
  };
}

async function setup(t, { pending = [], receipts = {}, changeViews = () => {} } = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ppt-submission-browser-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const views = Object.fromEntries(Object.keys(titles).map(stage => [stage, review(stage)]));
  views.style.next_actions = [{ stage: 'style-requests', label: '查看风格候选生成请求' }];
  views['style-requests'].next_actions = [{ stage: 'style', label: '返回风格选择' }];
  views['style-requests'].request_hashes = [requestHash];
  changeViews(views);
  const model = {
    schema_version: 1, title: '合成提交状态测试', summary: '无 Provider 请求、无业务审批。', demo: false,
    brief: [], sources: [], styles: [], chapters: [], previews: { layout: [], final: [], editable: [] }, deliverables: [],
    runtime: { run_id: 'synthetic-submissions', snapshot_hash: snapshot, narrative_locked: false, style_locked: false, reviews: [], feedback: [], stage: 'style' },
  };
  const state = { schema_version: 1, run_id: model.runtime.run_id, material_id: materialIdentity(root), updated_at: '2026-10-28T12:35:00.000Z', drafts: {}, submission: pending[0] ?? null, submissions: pending.slice(1), submission_history: [] };
  const material = { id: state.material_id, reviews: views, state, receipts };
  const file = path.join(root, 'workbench', 'index.html');
  await fs.mkdir(path.dirname(file));
  const write = async () => fs.writeFile(file, await renderWorkbench(model, { assetRoot: root, material }));
  await write();
  const browser = await chromium.launch({ headless: true, channel: 'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, offline: true });
  const errors = [], network = [];
  context.on('page', page => { page.on('pageerror', e => errors.push(e.message)); page.on('request', r => { if (/^https?:/.test(r.url())) network.push(r.url()); }); });
  const page = await context.newPage();
  await page.goto(pathToFileURL(file).href);
  return { root, file, browser, context, page, state, material, model, views, write, errors, network };
}

async function open(page, stage) {
  if (!(await page.locator('#canvas-review').isVisible())) await page.locator('#canvas-review-open').click();
  await page.locator('.canvas-review-nav [data-stage="' + stage + '"]').click();
  await page.locator('.canvas-review-status').waitFor();
}

async function confirm(page, choice = null) {
  await page.locator('[data-approve]').click();
  for (const check of await page.locator('#canvas-review [data-check]').all()) await check.check();
  if (choice) await page.locator('#canvas-choice').selectOption(choice);
  await page.locator('#canvas-decision-submit').click();
}

async function save(c, page = c.page) {
  if (await page.locator('#canvas-review').isVisible()) await page.locator('#canvas-review-close').click();
  const downloaded = page.waitForEvent('download');
  await page.locator('#material-save').click();
  const file = path.join(c.root, 'saved-' + crypto.randomUUID() + '.html');
  await (await downloaded).saveAs(file);
  return file;
}

async function screenshot(page, name, { narrow = false } = {}) {
  const directory = process.env.PPT_AGENT_MATERIAL_EVIDENCE;
  if (!directory) return;
  await fs.mkdir(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, name + '.png') });
  if (narrow) {
    await page.setViewportSize({ width: 390, height: 900 });
    assert(await page.locator('#canvas-review').evaluate(node => node.scrollWidth <= node.clientWidth));
    await page.screenshot({ path: path.join(directory, name + '-390.png') });
    await page.setViewportSize({ width: 1280, height: 900 });
  }
}

test('submission browser: another stage does not hide style confirmation; both explicit decisions survive portable HTML', async t => {
  const research = submission('research'), c = await setup(t, { pending: [research] });
  await open(c.page, 'style');
  assert.equal(await c.page.locator('[data-approve]').isVisible(), true);
  assert.equal(await c.page.locator('[data-approve]').isEnabled(), true);
  await screenshot(c.page, 'submission-other-stage-style-confirmation', { narrow: true });
  await confirm(c.page, 'direction-a');
  const initial = await observed(c.page), pending = submissions(initial);
  assert.equal(pending.length, 2);
  assert.deepEqual(pending.find(item => item.id === research.id), research);
  const style = pending.find(item => item.operation.input.stage === 'style');
  assert.equal(style.operation.input.choice, 'direction-a');
  assert(styleChecks.every(check => style.operation.input.checks[check]));
  assert.match(await c.page.locator('#material-status').innerText(), /保存材料|尚未送达|尚未写入|未自动送达/);
  await c.page.reload();
  assert.deepEqual(submissions(await observed(c.page)), pending);
  const saved = await save(c), portableContext = await c.browser.newContext({ offline: true }), portable = await portableContext.newPage();
  await portable.goto(pathToFileURL(saved).href);
  assert.deepEqual(submissions(await observed(portable)), pending);
  await portable.locator('#material-records-open').click();
  const records = await portable.locator('#material-records').innerText();
  assert.match(records, /研究与需求/); assert.match(records, /风格选择/);
  assert.match(records, /2026|12:34|20:34/); assert.match(records, /确认|批准/);
  await portableContext.close();
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: receipts only consume an exactly matching operation; conflicting identity stays visible', async t => {
  const applied = submission('research'), conflict = submission('style');
  const different = copy(conflict.operation); different.input.choice = 'other-direction';
  const c = await setup(t, { pending: [applied, conflict], receipts: {
    [applied.id]: { status: 'applied', operation_hash: hash(applied.operation), operation: applied.operation, result: { status: 'approved' } },
    [conflict.id]: { status: 'applied', operation_hash: hash(different), operation: different, result: { status: 'approved' } },
  } });
  const state = await observed(c.page);
  assert(!submissions(state).some(item => item.id === applied.id));
  assert(state.submission_history.some(item => item.id === applied.id && item.status === 'applied'));
  assert.deepEqual(submissions(state).find(item => item.id === conflict.id), conflict);
  await c.page.locator('#material-records-open').click();
  assert.match(await c.page.locator('#material-records').innerText(), /冲突|不一致/);
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: unknown outcome is preserved and cannot be withdrawn or repeated', async t => {
  const pending = submission('style'), c = await setup(t, { pending: [pending], receipts: {
    [pending.id]: { status: 'outcome-unknown', operation_hash: hash(pending.operation), operation: pending.operation, error: 'synthetic-dispatch-interrupted' },
  } });
  await open(c.page, 'style');
  assert.match(await c.page.locator('#canvas-review').innerText(), /未知|不明|核对原/);
  assert.equal(await c.page.locator('[data-approve]').isVisible() && await c.page.locator('[data-approve]').isEnabled(), false);
  await c.page.locator('#canvas-review-close').click();
  await c.page.locator('#material-records-open').click();
  const withdrawals = await c.page.locator('#material-records').getByRole('button', { name: /撤回/ }).all();
  for (const button of withdrawals) assert.equal(await button.isEnabled(), false);
  await screenshot(c.page, 'submission-unknown-outcome-records');
  assert.deepEqual(submissions(await observed(c.page)), [pending]);
  await c.page.locator('#material-records').getByRole('button', { name: '关闭', exact: true }).click();
  await c.page.reload();
  assert.deepEqual(submissions(await observed(c.page)), [pending]);
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: embedded and browser entries merge without losing a distinct pending decision', async t => {
  const research = submission('research'), style = submission('style'), c = await setup(t, { pending: [research] });
  const browserState = { ...copy(c.state), updated_at: '2026-10-28T12:36:00.000Z', submission: style, submissions: [] };
  await c.page.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key: 'ppt-material:' + c.material.id, value: browserState });
  await c.page.reload();
  const merged = submissions(await observed(c.page));
  assert.equal(merged.length, 2);
  assert.deepEqual(new Set(merged.map(item => item.id)), new Set([research.id, style.id]));
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

async function openVersion(c, name, material) {
  const file = path.join(c.root, name + '.html');
  await fs.writeFile(file, await renderWorkbench(c.model, { assetRoot: c.root, material }));
  const page = await c.context.newPage();
  await page.goto(pathToFileURL(file).href);
  return page;
}

async function watchStorage(...pages) {
  for (const page of pages) await page.evaluate(() => {
    window.submissionStorageEvents = 0;
    window.addEventListener('storage', () => { window.submissionStorageEvents++; });
  });
}

async function assertStorageSettles(...pages) {
  // A user edit should notify the other window once, not start a rewrite loop.
  await new Promise(resolve => setTimeout(resolve, 200));
  const first = await Promise.all(pages.map(page => page.evaluate(() => window.submissionStorageEvents)));
  await new Promise(resolve => setTimeout(resolve, 200));
  const last = await Promise.all(pages.map(page => page.evaluate(() => window.submissionStorageEvents)));
  assert(last.some(count => count > 0), 'the other browser window must observe the edit');
  assert(last.every(count => count <= 2), 'one edit must not generate repeated storage broadcasts');
  assert.deepEqual(last, first, 'storage events must stop after the edit has propagated');
}

test('submission browser: opposite queue ordering in two saved materials does not cause a storage rewrite loop', async t => {
  const research = submission('research'), style = submission('style'), c = await setup(t, { pending: [research, style] });
  await c.page.evaluate(hash => window.pptWorkbenchMaterial.setDraft('style', hash, { note: 'first window' }), contentHash('style'));
  const reverse = copy(c.material);
  reverse.state.submission = style; reverse.state.submissions = [research];
  const other = await openVersion(c, 'opposite-order', reverse);
  await watchStorage(c.page, other);
  await c.page.evaluate(hash => window.pptWorkbenchMaterial.setDraft('style', hash, { note: 'updated in first window' }), contentHash('style'));
  await assertStorageSettles(c.page, other);
  for (const page of [c.page, other]) {
    const state = await observed(page), pending = submissions(state);
    assert.equal(pending.length, 2);
    assert.deepEqual(pending.find(item => item.id === research.id), research);
    assert.deepEqual(pending.find(item => item.id === style.id), style);
    assert.equal(state.drafts['style/' + contentHash('style')].note, 'updated in first window');
  }
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: old unknown and fresh applied receipts stay accurate without broadcasting each other forever', async t => {
  const pending = submission('research'), receipt = { operation: pending.operation, operation_hash: hash(pending.operation) };
  const c = await setup(t, { pending: [pending], receipts: { [pending.id]: { ...receipt, status: 'outcome-unknown' } } });
  await c.page.evaluate(hash => window.pptWorkbenchMaterial.setDraft('style', hash, { note: 'old material' }), contentHash('style'));
  const applied = copy(c.material); applied.receipts[pending.id] = { ...receipt, status: 'applied', result: { status: 'approved' } };
  const fresh = await openVersion(c, 'fresh-applied', applied);
  await watchStorage(c.page, fresh);
  await fresh.evaluate(hash => window.pptWorkbenchMaterial.setDraft('style', hash, { note: 'fresh material' }), contentHash('style'));
  await assertStorageSettles(c.page, fresh);
  assert.deepEqual(submissions(await observed(c.page)), [pending]);
  assert.equal(await c.page.evaluate(() => window.pptWorkbenchMaterial.pendingSubmissions()[0].status), 'outcome-unknown');
  const freshState = await observed(fresh);
  assert.deepEqual(submissions(freshState), []);
  assert(freshState.submission_history.some(item => item.id === pending.id && item.status === 'applied'));
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: open confirmation composers sync notes without turning restored drafts into new writes', async t => {
  const c = await setup(t);
  await open(c.page, 'style');
  await c.page.locator('[data-approve]').click();
  assert.equal(await c.page.locator('.review-composer').isVisible(), true);
  const other = await c.context.newPage();
  await other.goto(pathToFileURL(c.file).href);
  await open(other, 'style');
  assert.equal(await other.locator('.review-composer').isVisible(), true);
  await watchStorage(c.page, other);
  await c.page.locator('#canvas-review-note').fill('窗口 A 修改的合成说明');
  await assertStorageSettles(c.page, other);
  for (const page of [c.page, other]) {
    assert.equal(await page.locator('#canvas-review-note').inputValue(), '窗口 A 修改的合成说明');
    assert.deepEqual(submissions(await observed(page)), []);
  }
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: unknown style generation shows a result-check hint rather than a confirmation claim', async t => {
  const c = await setup(t, { changeViews: views => {
    views['style-requests'].locked = true;
    views['style-requests'].can_approve = false;
    views['style-requests'].generation_summary = { status: 'outcome-unknown', label: '已有请求结果未知，请核对原请求' };
  } });
  await open(c.page, 'style');
  await c.page.getByRole('button', { name: '查看风格候选生成请求', exact: true }).click();
  assert.match(await c.page.locator('.review-action-hint').innerText(), /结果待核对/);
  assert.doesNotMatch(await c.page.locator('.review-action-hint').innerText(), /已确认/);
  assert.equal(await c.page.locator('[data-approve]').isEnabled(), false);
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: image marks and feedback resolutions do not block style, while marked layout and final reviews stay blocked', async t => {
  const marks = submission('layout', { type: 'feedback-marks', input: {
    review_hash: snapshot,
    marks: ['layout', 'final'].map(stage => ({ page_id: '01', stage, region_id: 'visual', image_hash: hash(stage + '-image'), box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 }, note: '合成图片标记' })),
  } });
  const resolved = submission('final', { type: 'resolve', input: { id: 'known-feedback', review_hash: snapshot, decision: 'resolve', evidence: '合成新图核对' } });
  const absent = submission('final', { type: 'resolve', input: { id: 'not-in-current-material', review_hash: snapshot, decision: 'resolve', evidence: '原反馈保留待核对' } });
  const c = await setup(t, { pending: [marks, resolved, absent] });
  c.model.runtime.feedback = [{ id: 'known-feedback', kind: 'mark', stage: 'final', status: 'open', note: '合成反馈' }];
  c.views.layout = review('layout', { title: '低画质布局' });
  c.views.final = review('final', { title: '最终画面' });
  await c.write(); await c.page.reload();
  await open(c.page, 'style');
  assert.equal(await c.page.locator('[data-approve]').isVisible(), true);
  assert.equal(await c.page.locator('[data-approve]').isEnabled(), true);
  await confirm(c.page, 'direction-a');
  assert.equal(submissions(await observed(c.page)).length, 4);
  for (const stage of ['layout', 'final']) {
    await open(c.page, stage);
    assert.equal(await c.page.locator('[data-approve]').isVisible(), false);
    assert.match(await c.page.locator('.review-decision-receipt').innerText(), /图像标记|图片标记/);
  }
  const records = await c.page.evaluate(() => window.pptWorkbenchMaterial.pendingSubmissions());
  assert.equal(records.find(item => item.id === resolved.id).stage, 'final');
  assert.equal(records.find(item => item.id === absent.id).stage, 'feedback');
  const state = await observed(c.page);
  for (const original of [marks, resolved, absent]) assert.deepEqual(submissions(state).find(item => item.id === original.id), original);
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: style generation has its own reachable request view while page requests stay separate', async t => {
  const c = await setup(t);
  await open(c.page, 'style');
  await c.page.getByRole('button', { name: '查看风格候选生成请求', exact: true }).click();
  assert.equal(await c.page.locator('#canvas-review-title').innerText(), '风格候选生成请求');
  await screenshot(c.page, 'submission-style-generation-request', { narrow: true });
  await confirm(c.page, requestHash);
  const pending = submissions(await observed(c.page));
  assert.equal(pending.length, 1);
  assert.equal(pending[0].operation.input.stage, 'style-requests');
  await c.page.getByRole('button', { name: '返回风格选择', exact: true }).click();
  assert.equal(await c.page.locator('[data-approve]').isVisible(), true);
  assert.equal(await c.page.locator('[data-approve]').isEnabled(), true);
  await c.page.locator('.canvas-review-nav [data-stage="requests"]').click();
  assert.equal(await c.page.locator('#canvas-review-title').innerText(), '页面生成请求');
  assert.equal(await c.page.locator('#canvas-choice option').count(), 0);
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});

test('submission browser: canonical and symlink file URLs preserve material identity; browser storage sharing is measured', async t => {
  const c = await setup(t), linked = path.join(c.root, 'outputs', '材料.html');
  await fs.mkdir(path.dirname(linked)); await fs.symlink(c.file, linked);
  assert.equal(await fs.realpath(linked), await fs.realpath(c.file));
  await c.page.evaluate(hash => window.pptWorkbenchMaterial.setDraft('style', hash, { note: 'canonical-path-only-probe' }), contentHash('style'));
  const alias = await c.context.newPage(); await alias.goto(pathToFileURL(linked).href);
  const aliasState = await observed(alias), canonicalState = await observed(c.page);
  assert.equal(aliasState.material_id, canonicalState.material_id);
  const shared = aliasState.drafts['style/' + contentHash('style')]?.note === 'canonical-path-only-probe';
  const evidence = {
    synthetic: true, browser: await c.browser.version(), canonical_and_symlink_resolve_same_file: true,
    material_identity_equal: true, local_storage_shared_for_these_file_urls: shared,
    conclusion: shared ? 'This Chrome context shares file storage for these URLs; other hosts are not inferred.' : 'This Chrome context keeps different file URL drafts; saved HTML is required to transfer them.',
  };
  t.diagnostic(JSON.stringify(evidence));
  if (process.env.PPT_AGENT_MATERIAL_EVIDENCE) {
    await fs.mkdir(process.env.PPT_AGENT_MATERIAL_EVIDENCE, { recursive: true });
    await fs.writeFile(path.join(process.env.PPT_AGENT_MATERIAL_EVIDENCE, 'file-url-storage-observation.json'), JSON.stringify(evidence, null, 2) + '\n');
  }
  const saved = await save(c), freshContext = await c.browser.newContext({ offline: true }), fresh = await freshContext.newPage();
  await fresh.goto(pathToFileURL(saved).href);
  assert.equal((await observed(fresh)).drafts['style/' + contentHash('style')].note, 'canonical-path-only-probe');
  await freshContext.close();
  assert.deepEqual(c.errors, []); assert.deepEqual(c.network, []);
});
