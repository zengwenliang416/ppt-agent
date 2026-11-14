import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, readJson, optionalJson, readBytes, writeJson, writeText, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { bytesHash } from './images-provider.mjs';
import { fullDirectory, fullPlanDirectory, validateFullDeckPlanInWriter } from './layout-full-plan.mjs';
import { validateLayoutCompositionInWriter } from './layout-compose.mjs';
import { readReviewState, evaluateLayoutReviews, persistReviewOperationInWriter, calibrationChecks } from './layout-calibration.mjs';
import { withLayoutReadPass } from './layout-read-pass.mjs';
import { assertNoWorkbenchMarks } from '../../_shared/scripts/workbench-feedback.mjs';
import { readLayoutPreparationArtifacts } from '../../_shared/scripts/layout-preparation-artifacts.mjs';

const ownFile = fileURLToPath(import.meta.url);
const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export async function fullDeckSnapshotInWriter(workspace, runId, options) {
  return withLayoutReadPass(() => readFullDeckSnapshot(workspace, runId, options));
}

async function readFullDeckSnapshot(workspace, runId, options) {
  const root = await runDirectory(workspace, runId), active = await readJson(root, fullDirectory + '/state.json');
  await assertNoWorkbenchMarks(root, 'layout');
  const prepared = await validateFullDeckPlanInWriter(workspace, runId, active.plan_hash, options);
  const artifacts = await readLayoutPreparationArtifacts(root, { full: true });
  const base = fullPlanDirectory(prepared.plan_hash), reviewDirectory = base + '/review';
  const selection = await optionalJson(root, base + '/composition-state.json');
  if (selection) assert(selection.schema_version === 1 && selection.preparation_hash === prepared.plan_hash && record(selection.pages) &&
    Object.keys(selection.pages).every(id => prepared.page_ids.includes(id)), 'invalid-full-deck-composition-state');
  const sourcePages = [];
  for (const id of prepared.plan.page_ids) {
    const calibrated = prepared.plan.calibration_pages.find(p => p.page_id === id);
    const entry = calibrated ?? (selection && Object.hasOwn(selection.pages, id) ? selection.pages[id] : null);
    if (!entry) {
      const preparation = artifacts.pages.find(p => p.page_id === id);
      sourcePages.push({ page_id: id, status: 'missing', preparation, issues: preparation?.issues ?? [] }); continue;
    }
    assert(sha(entry.composition_hash) && sha(entry.manifest_hash), 'invalid-full-deck-composition-entry');
    const manifest = await readJson(root, 'imagegen/layout/compositions/' + entry.composition_hash + '/manifest.json');
    assert(hash(manifest) === entry.manifest_hash && manifest.input.visual_input.page_id === id, 'full-deck-composition-selection-changed');
    if (!calibrated) {
      assert(manifest.input.visual_input.deck_plan_hash === prepared.plan_hash, 'full-deck-composition-scope-mismatch');
      const valid = await validateLayoutCompositionInWriter(workspace, runId, manifest.input, options);
      assert(valid.composition_hash === entry.composition_hash, 'full-deck-composition-hash-mismatch');
    }
    sourcePages.push({ page_id: id, status: 'needs-review', composition_hash: entry.composition_hash,
      manifest_hash: entry.manifest_hash, composite_hash: manifest.hashes.composite, fixture: manifest.basis.fixture,
      calibration_reused: Boolean(calibrated), issues: manifest.issues, source_evidence: manifest.recipe.source_evidence ?? [] });
  }
  const state = await readReviewState(root, reviewDirectory);
  const policyHash = hash({ checks: calibrationChecks, sources: [
    bytesHash(await readBytes(path.dirname(ownFile), path.basename(ownFile))),
    bytesHash(await readBytes(path.dirname(ownFile), 'layout-calibration.mjs')),
  ] });
  const selectionHash = hash({ plan_hash: prepared.plan_hash, pages: sourcePages });
  const basis = { selection_hash: selectionHash, review_state_hash: hash(state), policy_hash: policyHash, generation_hash: prepared.plan_hash };
  const evaluated = evaluateLayoutReviews(sourcePages, state, policyHash, selectionHash);
  const snapshot = { schema_version: 1, run_id: runId, plan_hash: prepared.plan_hash,
    calibration_lock_hash: prepared.plan.calibration_lock_hash, upstream: prepared.plan.upstream, basis,
    page_ids: prepared.plan.page_ids, ...evaluated,
    ready: evaluated.pages.every(p => p.status !== 'missing') && evaluated.issues.length === 0, layout_approved: false };
  return { root, reviewDirectory, state, snapshot, snapshot_hash: hash(basis) };
}

export async function inspectFullDeck(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { snapshot, snapshot_hash } = await fullDeckSnapshotInWriter(workspace, runId, options);
    return { ...snapshot, snapshot_hash };
  });
}

export async function recordFullDeckOperation(workspace, runId, operation, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    assert(!(await optionalJson(root, 'imagegen/layout/layout-lock.json')), 'layout-already-locked');
    const c = await fullDeckSnapshotInWriter(workspace, runId, options);
    const result = await persistReviewOperationInWriter(root, c.reviewDirectory, c.state, c.snapshot, c.snapshot_hash, operation);
    return { ...result, status: 'full_deck_review_updated' };
  });
}

const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export async function buildFullDeckReview(workspace, runId, options) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { snapshot, snapshot_hash } = await fullDeckSnapshotInWriter(workspace, runId, options);
    const html = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>整套布局评审</title>' +
      '<style>body{margin:0;padding:4vw;background:#f6f1e8;color:#24323c;font:17px/1.7 Georgia,"Songti SC",serif}main{max-width:1200px;margin:auto}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(440px,100%),1fr));gap:24px}article{padding:18px;background:#fffaf2;border-top:3px solid #c35c43}img{width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}.issue{color:#a13620}</style><main>' +
      '<h1>整套低画质布局评审</h1><p>' + (snapshot.ready ? '逐页检查已满足；仍需用户核对整套风格、密度、节奏、素材重复并明确批准。' : '仍有缺页、待核对或阻断问题。') +
      '</p><p>静态快照不写审批，不授权付费请求。确认所有页面的当前版本；校准页复用不等于整套批准。</p><div class="grid">' +
      snapshot.pages.map((p, i) => '<article><h2>' + (i + 1) + ' / ' + esc(p.page_id) + '</h2>' + (p.status === 'missing' ? '<p class="issue">尚未合成</p>' :
        '<p>' + (p.calibration_reused ? '复用已批校准版本' : p.fixture ? '模拟图，不能批准' : '新增待审版本') +
        '</p><a href="compositions/' + p.composition_hash + '/review.html"><img alt="' + esc(p.page_id) + ' 布局图" src="compositions/' + p.composition_hash + '/composite.png"></a>' +
        '<pre>' + esc(JSON.stringify({ status: p.review_status, checks: p.checks, blockers: p.blockers }, null, 2)) + '</pre>') + '</article>').join('') +
      '</div><h2>问题与建议</h2><pre>' + esc(JSON.stringify(snapshot.annotations, null, 2)) + '</pre><h2>阻断项</h2><pre class="issue">' +
      esc(snapshot.issues.join('\n')) + '</pre><h2>整套评审指纹</h2><pre>' + snapshot_hash + '</pre></main></html>';
    await writeText(root, 'imagegen/layout/layout-review.html', html);
    await writeJson(root, 'imagegen/layout/layout-review.json', { ...snapshot, snapshot_hash, html_hash: bytesHash(Buffer.from(html)) });
    return { ...snapshot, snapshot_hash, review: path.join(root, 'imagegen/layout/layout-review.html') };
  });
}

async function main([mode, workspace, runId, inputFile, fontFile]) {
  if (['inspect', 'review'].includes(mode)) fontFile = inputFile;
  assert(['inspect', 'review', 'record'].includes(mode) && workspace && runId && fontFile, 'invalid-full-deck-review-command');
  const options = { font_file: path.resolve(fontFile), node_modules: process.env.PPT_AGENT_NODE_MODULES };
  if (mode === 'inspect') return inspectFullDeck(workspace, runId, options);
  if (mode === 'review') return buildFullDeckReview(workspace, runId, options);
  const operation = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  return recordFullDeckOperation(workspace, runId, operation, options);
}
if (process.argv[1] && path.resolve(process.argv[1]) === ownFile) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
