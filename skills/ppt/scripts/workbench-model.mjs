import crypto from 'node:crypto';
import { assert, hash, readBytes, readJson, optionalJson, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateIntake } from './intake.mjs';
import { briefIntake, INTAKE_FIELDS, researchReadiness } from '../../ppt-research/scripts/research.mjs';
import { readWorkbenchFeedback } from '../../_shared/scripts/workbench-feedback.mjs';
import { readLayoutPreparationArtifacts } from '../../_shared/scripts/layout-preparation-artifacts.mjs';

export const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
export const sha = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const short = (value, n = 2000) => String(value ?? '').replace(/\/(?:Users|Volumes|private|home)\/[^\s]+/g, '[本地资料]').slice(0, n);

// A projection of canonical artifacts, never a second workflow state or approval authority.
export async function workbenchSnapshot(workspace, runId) {
  const root = await runDirectory(workspace, runId);
  const intake = await validateIntake(workspace, runId);
  assert(!intake.blockers.length, 'workbench-invalid-intake');
  const basis = {}, files = {}, media = {};
  const json = async file => { const value = await optionalJson(root, file); basis[file] = hash(value); return value; };
  const bytes = async (file, expected) => {
    const data = await readBytes(root, file, 64 * 1024 * 1024), actual = digest(data);
    assert(!expected || expected === actual, 'workbench-artifact-hash-mismatch');
    basis[file] = actual; files[file] = actual; return actual;
  };
  const image = async (file, expected) => {
    assert(typeof file === 'string' && /\.(png|jpe?g|webp)$/i.test(file), 'workbench-image-path-required');
    return bytes(file, expected);
  };
  const request = await json('request.json');
  const requirements = await json('requirements-lock.json');
  const brief = requirements?.brief ?? await json('brief-draft.json');
  const researchPlan = await json('research-plan.json');
  const briefConfirmation=await json('brief-confirmation.json');
  const researchLock = await json('research-lock.json');
  await json('research-review-input.json');await json('research-gaps.json');await json('research-coverage.json');
  await json('research/evidence-assessment.json');
  const researchState = await json('research-state.json');
  let researchStatus = null;
  if (researchPlan && !researchLock && researchState?.status !== 'awaiting_plan_approval') {
    try { researchStatus = await researchReadiness(workspace, runId); }
    catch (error) { researchStatus = { state: 'blocked', issues: [failureCode(error)], ready_for_review: false }; }
    basis.research_readiness = hash(researchStatus);
  }
  const narrative = await json('narrative/narrative-plan.json');
  const narrativeLock = await json('narrative/narrative-lock.json');
  const specs = await json('narrative/page-specs.json');
  await json('narrative/page-spec-lock.json');
  await json('narrative/revision-state.json');
  await json('narrative/revision-review.json');
  const pack = await json('materials/material-pack.json');
  await json('materials/material-review-data.json');
  await json('materials/material-freeze.json');
  const stylePlan = await json('imagegen/style/plan.json');
  const styleLock = await json('style-lock.json');
  const layoutLock = await json('imagegen/layout/layout-lock.json');
  const finalLock = await json('imagegen/final/final-image-lock.json');
  const editableLock = await json('editable-ppt/editable-ppt-lock.json');
  const deliveryLock = await json('delivery/delivery-lock.json');
  await json('workbench/feedback.json');
  const feedback = await readWorkbenchFeedback(root);
  const model = { schema_version: 1, title: short(brief?.fields?.topic?.value ?? narrative?.core_message ?? request?.original_request ?? runId, 160),
    summary: '当前任务的实时工件；审批由对应阶段重新校验。', demo: false,
    brief: Object.entries(brief?.fields ?? {}).filter(([k]) => INTAKE_FIELDS[k]).map(([k, v]) => ({ label: INTAKE_FIELDS[k].label, value: short(Array.isArray(v.value) ? v.value.join('、') : v.value, 500) })),
    sources: [], styles: [], chapters: [], previews: { layout: [], final: [], editable: [] }, deliverables: [] };
  if (!researchPlan && !researchLock) model.intake = briefIntake(brief);
  let sources = [];
  try { const raw = await readBytes(root, 'research/sources.jsonl'); basis['research/sources.jsonl'] = digest(raw); sources = raw.toString('utf8').trim().split('\n').filter(Boolean).map(JSON.parse); }
  catch (e) { if (e.code !== 'ENOENT') throw e; basis['research/sources.jsonl'] = null; }
  model.sources = sources.slice(0, 100).map((s, i) => ({ id: 'source-' + i, title: short(s.title ?? s.source_id, 160),
    note: short(s.publisher ?? s.source_type), reference: short(s.url ?? s.location ?? s.source_id, 500) }));
  for (const c of stylePlan?.candidates ?? []) {
    const id = c.direction.candidate_id, state = await json('imagegen/style/candidates/' + id + '/state.json');
    const item = { id, title: short(c.direction.name, 100), note: short(c.direction.rationale) };
    if (state?.status === 'succeeded') {
      const receipt = await json('imagegen/style/candidates/' + id + '/receipt.json');
      assert(state.plan_hash === hash(stylePlan) && state.receipt_hash === hash(receipt), 'workbench-stale-style');
      item.image = 'imagegen/style/candidates/' + id + '/image.png';
      await image(item.image, receipt.image_hash);
    }
    model.styles.push(item);
  }
  if (!stylePlan && brief?.fields?.style) model.styles.push({ id: 'explicit-style', title: '用户指定风格', note: short(brief.fields.style.value) });
  for (const s of narrative?.sections ?? []) model.chapters.push({ id: s.section_id, title: short(s.title, 100), summary: short(s.summary),
    pages: narrative.pages.filter(p => p.section_id === s.section_id).map(p => {
      const spec = specs?.pages.find(s => s.page_id === p.page_id);
      return { id: p.page_id, title: short(p.conclusion, 160), summary: short(p.summary),
        notes: short(spec?.speaker?.points?.join('\n')), layout: short(spec?.layout?.grammar), evidence_ids: [],
        // Keep the authoritative design through validation; rendering owns the
        // visible projection, which intentionally no longer has source annotations.
        ...((spec?.visual_plan??p.visual_plan) ? { visual_plan: structuredClone(spec?.visual_plan??p.visual_plan),layout_system:styleLock?.direction?.system??{font_family:'Arial Unicode MS',font_sizes:{title:44,body:28,source:16},colors:{paper:'#F4F6FA',ink:'#28354B',accent:'#456ED5'},margin:48,gap:16} } : {}) };
    }) });
  const pageIds = model.chapters.flatMap(c => c.pages.map(p => p.id));
  const add = async (stage, id, file, expected, detail = {}) => {
    assert(pageIds.includes(id), 'workbench-preview-page-mismatch');
    const imageHash = await image(file, expected);
    // Placeholder pixels are viewable but never become a feedback target.
    if (!detail.placeholder) media[stage + ':' + id] = { file, image_hash: imageHash, ...detail };
    model.previews[stage].push({ page_id: id, image: file,
      note: detail.placeholder ? '准备稿 · 内容与布局参考；尚不能批准或框选修改' : detail.fixture ? '工程模拟图片 · 仅验证程序，不能作为作品验收' : detail.legacy ? '历史视觉层合成结果；不构成整页含文字生图验收' : stage === 'editable' ? '可编辑重建当前版本；查看不等于批准' : '模型整页当前版本；查看不等于批准',
      ...(detail.placeholder ? { placeholder: true, issues: detail.issues } : {}) });
  };
  const prepared = await readLayoutPreparationArtifacts(root);
  Object.assign(basis, prepared.basis);
  let preparationPages = prepared.pages;
  const full = await json('imagegen/layout/full-deck/state.json');
  let selections = await json('imagegen/layout/composition-state.json');
  if (full) {
    assert(sha(full.plan_hash), 'workbench-invalid-layout-plan');
    // Resolve the same plan directory used by the layout runtime.
    const { fullPlanDirectory } = await import('../../ppt-imagegen/scripts/layout-full-plan.mjs');
    const folder = fullPlanDirectory(full.plan_hash);
    const preparation = await json(folder + '/preparation.json');
    const plan = preparation?.plan;
    const rest = await json(folder + '/composition-state.json');
    selections = { pages: { ...Object.fromEntries((plan?.calibration_pages ?? []).map(p => [p.page_id, p])), ...rest?.pages } };
    const fullPreparation = await readLayoutPreparationArtifacts(root, { full: true });
    Object.assign(basis, fullPreparation.basis);
    preparationPages = [...preparationPages, ...fullPreparation.pages];
  }
  for (const id of pageIds) {
    const selected = selections?.pages?.[id] ?? layoutLock?.pages?.find(p => p.page_id === id);
    if (selected?.composition_hash) {
      assert(sha(selected.composition_hash), 'workbench-invalid-composition');
      const folder = 'imagegen/layout/compositions/' + selected.composition_hash;
      const manifest = await json(folder + '/manifest.json');
      assert(manifest && (!selected.manifest_hash || hash(manifest) === selected.manifest_hash), 'workbench-layout-selection-changed');
      await add('layout', id, folder + '/composite.png', manifest.hashes.composite, { composition_hash: selected.composition_hash, fixture: manifest.basis?.fixture === true, legacy: manifest.basis?.pipeline_contract !== 'full-page-text-v1' });
    } else {
      const preparation = preparationPages.find(p => p.page_id === id);
      if (preparation?.image) await add('layout', id, preparation.image, preparation.image_hash,
        { placeholder: true, issues: preparation.issues });
    }
    const selectedFinal = await json('imagegen/final/composition-selections/' + id + '.json');
    if (selectedFinal) {
      assert(sha(selectedFinal.composition_hash), 'workbench-invalid-composition');
      const manifest = await json('imagegen/final/compositions/' + selectedFinal.composition_hash + '/manifest.json');
      assert(manifest?.page_id === id && hash(manifest) === selectedFinal.manifest_hash, 'workbench-final-selection-changed');
      await add('final', id, manifest.files.composite, manifest.hashes.composite, { composition_hash: selectedFinal.composition_hash, fixture: manifest.basis?.fixture === true, legacy: manifest.basis?.pipeline_contract !== 'full-page-text-v1' });
    }
  }
  const deckSelection = await json('editable-ppt/final/deck-selection.json');
  const deckId = editableLock?.deck_id ?? deckSelection?.deck_id;
  if(!deckId) for(const id of pageIds){const selection=await json('editable-ppt/pages/'+id+'/render-selection.json');if(selection){assert(sha(selection.render_id),'workbench-invalid-render');const folder='editable-ppt/pages/'+id+'/renders/'+selection.render_id;const receipt=await json(folder+'/receipt.json');await add('editable',id,folder+'/render.png',receipt.files['render.png']);}}
  if (deckId) {
    assert(sha(deckId), 'workbench-invalid-deck');
    const prefix = 'editable-ppt/final/versions/' + deckId, receipt = await json(prefix + '/receipt.json');
    for (const id of pageIds) if (receipt?.files?.['pages/' + id + '/render.png'])
      await add('editable', id, prefix + '/pages/' + id + '/render.png', receipt.files['pages/' + id + '/render.png']);
  }
  const delivery = await json('output/delivery-manifest.json');
  if (delivery) {
    for (const file of delivery.files) {
      assert(sha(file.sha256), 'workbench-delivery-file-hash-required');
      await bytes('output/' + file.path, file.sha256);
      if (/\.(pptx|pdf|md|html)$/.test(file.path)) model.deliverables.push({ title: short(file.path, 160), kind: file.path.split('.').at(-1).toUpperCase(), reference: 'output/' + file.path });
    }
  }
  const reviews = [];
  const snapshotHash = hash({ run_id: runId, basis });
  model.runtime = { brief_status:briefConfirmation?.brief_hash===hash(brief)&&briefConfirmation?.scope==='initial-brief'&&briefConfirmation?.approved_by==='user'&&briefConfirmation?.decision==='confirm'?'已确认':Object.entries(INTAKE_FIELDS).some(([key,spec])=>spec.required&&(brief?.fields?.[key]?.value===undefined||brief?.fields?.[key]?.value===''))?'待填写':'待确认',run_id: runId, snapshot_hash: snapshotHash, narrative_locked: Boolean(narrativeLock),
    ...(prepared.state ? { layout_calibration_page_ids: prepared.manifest.plan.calibration.page_ids } : {}),
    style_locked: Boolean(styleLock), reviews, feedback: feedback.items.map(i => ({ id: i.id, kind: i.kind, status: i.status, note: i.note ?? '', page_id: i.page_id ?? '', stage: i.stage ?? '',
      ...(i.kind === 'mark' ? { box: i.request.box, image_hash: i.request.image_hash, region_id: i.request.region_id } : { candidate_id: i.request.candidate_id }) })),
    stage: deliveryLock ? '交付记录待重验' : editableLock ? '可编辑整套待重验' : finalLock ? '最终图片待重验' : layoutLock ? '布局待重验' : prepared.state ? '布局准备稿 · 未批准' : narrativeLock ? '页面规划' : narrative ? '叙事规划' : pack ? '素材整理' : researchLock ? '风格与素材' : researchStatus?.issues.length ? '研究证据待处理' : researchStatus?.ready_for_review ? '研究结果待评审' : researchState?.status === 'awaiting_plan_approval' ? '研究计划待批准' : '需求与研究' };
  return { root, model, snapshot_hash: snapshotHash, basis, media, files, feedback, narrative, narrativeLock, stylePlan, styleLock };
}
