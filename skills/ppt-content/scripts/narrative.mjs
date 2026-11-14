import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, record, hash, rejectCredentials, readJson, optionalJson, readText, writeJson, withWriter, runDirectory, failureCode } from '../../_shared/scripts/run-files.mjs';
import { validateMaterialFreeze } from './material-pack.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';
import { guardNarrativeRevision } from './narrative-revision-files.mjs';
import { validateVisualPlan } from '../../_shared/scripts/page-visual-plan.mjs';

const text = x => typeof x === 'string' && x.trim().length > 0;
const identifier = x => typeof x === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(x);
const roles = ['setup', 'tension', 'proof', 'climax', 'resolution', 'action'];
const frames = ['pyramid', 'scqa', 'pas', 'teaching', 'chronological', 'launch'];
const levels = ['low', 'medium', 'high'];
export const narrativeOperationTypes = ['select-candidate', 'reorder-pages', 'reorder-sections', 'edit-canvas', 'add-page', 'remove-page', 'merge-pages', 'split-page', 'edit-narrative-page', 'set-page-designs', 'set-source-display'];

export async function narrativeContext(workspace, runId) {
  const root = await runDirectory(workspace, runId);
  const revision = await guardNarrativeRevision(root);
  assert(!revision || revision.revision.review.run_id === runId, 'revision-run-mismatch');
  const material = await validateMaterialFreeze(workspace, runId);
  const pack = await readJson(root, 'materials/material-pack.json');
  const requirements = await readJson(root, 'requirements-lock.json');
  const claims = (await readText(root, 'research/claims.jsonl')).trim().split('\n').filter(Boolean).map(x => JSON.parse(x));
  return { root, pack, requirements, claims, revision,
    upstream: { material_freeze_hash: material.material_freeze_hash, research_lock_hash: pack.upstream.research_lock_hash,
      requirements_lock_hash: pack.upstream.requirements_lock_hash, style_hash: pack.style.hash } };
}

export function validateNarrative(plan, ctx) {
  rejectCredentials(plan);
  assert(record(plan) && identifier(plan.candidate_id) && frames.includes(plan.framework) && text(plan.rationale) && text(plan.core_message), 'invalid-narrative');
  assert(Array.isArray(plan.sections) && plan.sections.length && plan.sections.every(s => identifier(s.section_id) && text(s.title)), 'invalid-sections');
  assert(new Set(plan.sections.map(s => s.section_id)).size === plan.sections.length, 'duplicate-section');
  assert(Array.isArray(plan.pages) && plan.pages.length && plan.pages.length <= 200, 'invalid-narrative-pages');
  const issues = [];
  const pageIds = new Set();
  const covered = new Set();
  let seconds = 0, sectionOrder = -1;
  for (const page of plan.pages) {
    assert(identifier(page.page_id) && !pageIds.has(page.page_id), 'duplicate-or-invalid-page-id');
    pageIds.add(page.page_id);
    assert(roles.includes(page.role) && text(page.conclusion) && Number.isFinite(page.seconds) && page.seconds > 0, 'invalid-page-narrative');
    if(page.visual_plan)validateVisualPlan(page.visual_plan,page.conclusion);
    const section = plan.sections.findIndex(s => s.section_id === page.section_id);
    assert(section >= sectionOrder && section >= 0, 'section-order-mismatch');
    sectionOrder = section;
    assert(Array.isArray(page.module_ids) && page.module_ids.length && new Set(page.module_ids).size === page.module_ids.length, 'page-modules-required');
    for (const id of page.module_ids) {
      const module = ctx.pack.modules.find(m => m.module_id === id);
      assert(module && ['must-use', 'recommended'].includes(module.priority), 'unavailable-page-module');
      covered.add(id);
    }
    seconds += page.seconds;
  }
  for (const module of ctx.pack.modules) if (module.priority === 'must-use' && !covered.has(module.module_id)) issues.push('must-use-module-uncovered:' + module.module_id);
  if (plan.pages.length > ctx.requirements.brief.fields.page_budget.value) issues.push('page-budget-overflow');
  if (seconds > ctx.requirements.brief.fields.duration_minutes.value * 60) issues.push('speaking-time-overflow');
  for (const role of ['setup', 'climax', 'resolution', 'action']) if (!plan.pages.some(p => p.role === role)) issues.push('missing-narrative-role:' + role);
  if (plan.pages[0].role !== 'setup' || plan.pages.at(-1).role !== 'action') issues.push('weak-narrative-boundaries');
  if (plan.pages.findIndex(p => p.role === 'climax') > plan.pages.findIndex(p => p.role === 'resolution')) issues.push('resolution-before-climax');
  if (new Set(plan.pages.map(p => p.conclusion.trim())).size !== plan.pages.length) issues.push('repeated-conclusions');
  return { ready: !issues.length, issues, page_count: plan.pages.length, seconds };
}

function validateCandidates(input, ctx) {
  assert(record(input) && Array.isArray(input.candidates) && input.candidates.length >= 1 && input.candidates.length <= 3, 'one-to-three-candidates-required');
  for (const candidate of input.candidates) {
    validateNarrative(candidate, ctx);
    assert(!['upstream', 'candidates_hash', 'revision'].some(k => Object.hasOwn(candidate, k)), 'reserved-narrative-field');
  }
  assert(new Set(input.candidates.map(c => c.candidate_id)).size === input.candidates.length, 'duplicate-candidate');
  if (input.candidates.length > 1) assert(text(input.alternatives_reason), 'candidate-tradeoff-required');
  assert(input.candidates.some(c => c.candidate_id === input.selected_candidate_id), 'selected-candidate-required');
}

export async function readNarrativeDraft(ctx) {
  const plan = await readJson(ctx.root, 'narrative/narrative-plan.json');
  const candidates = await readJson(ctx.root, 'narrative/narrative-candidates.json');
  validateCandidates(candidates, ctx);
  const diagnostics = validateNarrative(plan, ctx);
  assert(hash(plan.upstream) === hash(ctx.upstream), 'stale-narrative-upstream');
  assert(candidates.candidates.some(c => c.candidate_id === plan.candidate_id), 'unknown-narrative-candidate');
  if (plan.candidates_hash) assert(plan.candidates_hash === hash(candidates), 'stale-narrative-candidates');
  let version = plan;
  const seen = new Set();
  const revisionPlanHash = ctx.revision ? hash(ctx.revision.revision.target['narrative-plan.json']) : null;
  let currentGeneration = !revisionPlanHash;
  while (version.revision) {
    if (hash(version) === revisionPlanHash) currentGeneration = true;
    assert(record(version.revision) && /^[a-f0-9]{64}$/.test(version.revision.operation_hash) &&
      !seen.has(version.revision.operation_hash) && Array.isArray(version.revision.used_page_ids) && version.revision.used_page_ids.every(identifier) &&
      new Set(version.revision.used_page_ids).size === version.revision.used_page_ids.length &&
      version.pages.every(p => version.revision.used_page_ids.includes(p.page_id)), 'invalid-narrative-revision');
    seen.add(version.revision.operation_hash);
    const receipt = await readJson(ctx.root, 'narrative/operations/' + version.revision.operation_hash + '.json');
    assert(hash(receipt.operation) === version.revision.operation_hash && /^[a-f0-9]{64}$/.test(receipt.operation.before_hash) &&
      receipt.after_hash === hash(version) && hash(receipt.after_proposal) === hash(version), 'invalid-narrative-operation-receipt');
    const previous = await readJson(ctx.root, 'narrative/history/plan-' + receipt.operation.before_hash + '.json');
    assert(hash(previous) === receipt.operation.before_hash, 'invalid-narrative-history');
    const usedBefore = previous.revision?.used_page_ids ?? candidates.candidates.flatMap(c => c.pages.map(p => p.page_id));
    assert(usedBefore.every(id => version.revision.used_page_ids.includes(id)), 'retired-page-identity-lost');
    version = previous;
  }
  if (hash(version) === revisionPlanHash) currentGeneration = true;
  assert(currentGeneration, 'stale-narrative-generation');
  // Original candidates remain immutable audit artifacts, including the initial recommendation.
  const original = candidates.candidates.find(c => c.candidate_id === candidates.selected_candidate_id);
  assert(hash(version) === hash({ ...original, upstream: ctx.upstream, ...(version.candidates_hash ? { candidates_hash: hash(candidates) } : {}) }), 'unrecorded-narrative-change');
  return { plan, candidates, diagnostics };
}

export async function saveNarrative(workspace, runId, input) {
  const ctx = await narrativeContext(workspace, runId);
  rejectCredentials(input);
  validateCandidates(input, ctx);
  const plan = input.candidates.find(c => c.candidate_id === input.selected_candidate_id);
  assert(plan, 'selected-candidate-required');
  const diagnostics = validateNarrative(plan, ctx);
  return withWriter(ctx.root, async () => {
    assert(!(await optionalJson(ctx.root, 'narrative/narrative-plan.json')), 'narrative-already-exists');
    await writeJson(ctx.root, 'narrative/narrative-candidates.json', input);
    const document = { ...plan, upstream: ctx.upstream, candidates_hash: hash(input) };
    await writeJson(ctx.root, 'narrative/narrative-plan.json', document);
    await writeJson(ctx.root, 'narrative/narrative-diagnostics.json', { ...diagnostics, plan_hash: hash(document) });
    return { ...diagnostics, status: 'narrative_review', plan_hash: hash(document) };
  });
}

export function proposeNarrativeOperation(current, candidates, ctx, operation) {
  rejectCredentials(operation);
  assert(record(operation) && operation.schema_version === 1 && narrativeOperationTypes.includes(operation.type) &&
    operation.actor === 'user' && text(operation.reason) && text(operation.timestamp) && Number.isFinite(Date.parse(operation.timestamp)) &&
    Object.keys(operation).every(k => ['schema_version', 'type', 'actor', 'reason', 'timestamp', 'before_hash', 'page_id', 'value'].includes(k)), 'invalid-narrative-operation');
    assert(operation.before_hash === hash(current), 'stale-narrative-operation');
    let next = structuredClone(current);
    const used = new Set(current.revision?.used_page_ids ?? candidates.candidates.flatMap(c => c.pages.map(p => p.page_id)));
    const value = operation.value;
    const pageIndex = () => {
      const index = next.pages.findIndex(p => p.page_id === operation.page_id);
      assert(index >= 0, 'unknown-page-id');
      return index;
    };
    const fresh = page => {
      assert(record(page) && identifier(page.page_id) && !used.has(page.page_id), 'page-id-already-used');
      used.add(page.page_id);
    };
    const permutation = (ids, items, key) => {
      assert(Array.isArray(ids) && ids.length === items.length && new Set(ids).size === ids.length &&
        ids.every(id => items.some(item => item[key] === id)), 'invalid-order-permutation');
      return ids.map(id => items.find(item => item[key] === id));
    };
    const sameModules = (a, b) => hash([...new Set(a.flatMap(p => p.module_ids))].sort()) === hash([...new Set(b.flatMap(p => p.module_ids))].sort());
    if (operation.type === 'select-candidate') {
      const candidate = candidates.candidates.find(c => c.candidate_id === value);
      assert(candidate, 'unknown-narrative-candidate');
      assert(candidate.candidate_id !== current.candidate_id, 'candidate-already-selected');
      next = { ...structuredClone(candidate), upstream: ctx.upstream, candidates_hash: hash(candidates) };
    }
    if (operation.type === 'reorder-pages') next.pages = permutation(value, next.pages, 'page_id');
    if (operation.type === 'reorder-sections') {
      next.sections = permutation(value, next.sections, 'section_id');
      next.pages = next.sections.flatMap(s => next.pages.filter(p => p.section_id === s.section_id));
    }
    if (operation.type === 'edit-canvas') {
      assert(record(value) && Object.keys(value).every(k => ['section_order', 'page_orders', 'nodes'].includes(k)) &&
        Array.isArray(value.nodes) && value.nodes.length <= 212, 'invalid-canvas-operation');
      next.sections = permutation(value.section_order, next.sections, 'section_id');
      if (value.page_orders !== null) assert(record(value.page_orders) &&
        Object.keys(value.page_orders).every(id => next.sections.some(s => s.section_id === id)), 'invalid-canvas-page-orders');
      next.pages = next.sections.flatMap(s => {
        const pages = next.pages.filter(p => p.section_id === s.section_id);
        return Object.hasOwn(value.page_orders ?? {}, s.section_id) ? permutation(value.page_orders[s.section_id], pages, 'page_id') : pages;
      });
      const seen = new Set();
      for (const node of value.nodes) {
        assert(record(node) && ['chapter', 'page'].includes(node.kind) && identifier(node.id) && text(node.title) &&
          node.title.length <= 160 && typeof node.summary === 'string' && node.summary.length <= 2000 &&
          Object.keys(node).every(k => ['kind', 'id', 'title', 'summary'].includes(k)) && !seen.has(node.kind + ':' + node.id), 'invalid-canvas-node');
        seen.add(node.kind + ':' + node.id);
        const item = node.kind === 'chapter' ? next.sections.find(s => s.section_id === node.id) : next.pages.find(p => p.page_id === node.id);
        assert(item, 'unknown-canvas-node');
        item[node.kind === 'chapter' ? 'title' : 'conclusion'] = node.title;
        if(node.kind==='page'&&item.visual_plan)item.visual_plan.copy.conclusion=node.title;
        if ((item.summary ?? '') !== node.summary) item.summary = node.summary;
      }
    }
    if (operation.type === 'set-source-display') {
      assert(record(value) && Object.keys(value).every(k => ['source_display', 'annotations'].includes(k)) &&
        ['show', 'hide'].includes(value.source_display) && (!Object.hasOwn(value, 'annotations') || record(value.annotations)), 'invalid-source-display-edit');
      const annotations = value.annotations ?? {};
      assert(Object.keys(annotations).every(id => next.pages.some(p => p.page_id === id)), 'unknown-source-display-page');
      for (const page of next.pages) {
        assert(record(page.visual_plan), 'source-display-requires-page-design:' + page.page_id);
        page.visual_plan.source_display = value.source_display;
        if (Object.hasOwn(annotations, page.page_id)) page.visual_plan.source_annotations = structuredClone(annotations[page.page_id]);
        validateVisualPlan(page.visual_plan, page.conclusion);
      }
    }
    if (operation.type === 'set-page-designs') {
      assert(Array.isArray(value) && value.length === next.pages.length &&
        value.every(item => record(item) && Object.keys(item).length === 2 &&
          identifier(item.page_id) && record(item.design)) &&
        new Set(value.map(item => item.page_id)).size === next.pages.length &&
        next.pages.every(page => value.some(item => item.page_id === page.page_id)),
      'complete-page-designs-required');
      for (const page of next.pages) {
        const design = value.find(item => item.page_id === page.page_id).design;
        validateVisualPlan(design, page.conclusion);
        page.visual_plan = structuredClone(design);
      }
    }
    if (operation.type === 'add-page') {
      assert(record(value) && Object.keys(value).every(k => ['after_page_id', 'page'].includes(k)), 'invalid-add-page');
      const index = value.after_page_id === null ? -1 : next.pages.findIndex(p => p.page_id === value.after_page_id);
      assert(value.after_page_id === null || index >= 0, 'unknown-insertion-anchor');
      fresh(value.page);
      next.pages.splice(index + 1, 0, value.page);
    }
    if (operation.type === 'remove-page') next.pages.splice(pageIndex(), 1);
    if (operation.type === 'edit-narrative-page') {
      const index = pageIndex();
      assert(record(value) && value.page_id === operation.page_id, 'page-id-must-be-preserved');
      next.pages[index] = value;
    }
    if (operation.type === 'merge-pages') {
      assert(record(value) && Array.isArray(value.page_ids) && value.page_ids.length >= 2 &&
        new Set(value.page_ids).size === value.page_ids.length && record(value.page), 'invalid-merge-pages');
      const index = next.pages.findIndex(p => p.page_id === value.page_ids[0]);
      const sources = next.pages.slice(index, index + value.page_ids.length);
      assert(index >= 0 && hash(sources.map(p => p.page_id)) === hash(value.page_ids), 'merge-requires-adjacent-pages');
      assert(value.page.page_id === sources[0].page_id, 'page-id-must-be-preserved');
      assert(sources.every(p => p.section_id === value.page.section_id) && sameModules(sources, [value.page]), 'merge-module-or-section-loss');
      assert(value.page.seconds >= sources.reduce((sum, p) => sum + p.seconds, 0), 'merge-time-compression-forbidden');
      next.pages.splice(index, sources.length, value.page);
    }
    if (operation.type === 'split-page') {
      const index = pageIndex(), source = next.pages[index];
      assert(Array.isArray(value) && value.length >= 2 && value.length <= 20 && value.every(record) &&
        value[0].page_id === source.page_id, 'invalid-split-pages');
      value.slice(1).forEach(fresh);
      assert(value.every(p => p.section_id === source.section_id) && sameModules([source], value), 'split-module-or-section-loss');
      assert(value.reduce((sum, p) => sum + p.seconds, 0) >= source.seconds, 'split-time-compression-forbidden');
      next.pages.splice(index, 1, ...value);
    }
    assert(hash(next) !== hash(current), 'narrative-operation-no-change');
    const diagnostics = validateNarrative(next, ctx);
    assert(diagnostics.ready, 'narrative-operation-invalid:' + diagnostics.issues.join(':'));
    const changed = new Set([...current.pages.map(p => p.page_id), ...next.pages.map(p => p.page_id)]);
    const changedPageIds = [...changed].filter(id => {
      const before = current.pages.findIndex(p => p.page_id === id), after = next.pages.findIndex(p => p.page_id === id);
      return before !== after || hash(current.pages[before] ?? null) !== hash(next.pages[after] ?? null);
    });
    next.candidates_hash = hash(candidates);
    next.revision = { operation_hash: hash(operation), used_page_ids: [...used] };
    return { plan: next, diagnostics, changed_page_ids: changedPageIds };
}

export async function applyNarrativeOperation(workspace, runId, operation) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const ctx = await narrativeContext(workspace, runId);
    for (const file of ['narrative-lock.json', 'page-specs.json', 'page-spec-lock.json']) {
      assert(!(await optionalJson(root, 'narrative/' + file)), 'narrative-revision-required');
    }
    const { plan: current, candidates } = await readNarrativeDraft(ctx);
    const { plan: next, diagnostics, changed_page_ids: changedPageIds } = proposeNarrativeOperation(current, candidates, ctx, operation);
    const after = hash(next);
    await writeJson(root, 'narrative/history/plan-' + hash(current) + '.json', current);
    await writeJson(root, 'narrative/operations/' + hash(operation) + '.json', {
      operation, after_hash: after, after_proposal: next, changed_page_ids: changedPageIds,
    });
    await writeJson(root, 'narrative/narrative-diagnostics.json', { ...diagnostics, plan_hash: after });
    // The canonical plan is the commit point. Interrupted preparatory writes are not authority.
    await writeJson(root, 'narrative/narrative-plan.json', next);
    return { status: 'narrative_review', plan_hash: after, diagnostics, changed_page_ids: changedPageIds };
  });
}

export async function validateNarrativeLock(workspace, runId) {
  const ctx = await narrativeContext(workspace, runId);
  const { plan, candidates } = await readNarrativeDraft(ctx);
  const lock = await readJson(ctx.root, 'narrative/narrative-lock.json');
  assert(record(lock), 'narrative-approval-required');
  assert(hash(plan.upstream) === hash(ctx.upstream) && validateNarrative(plan, ctx).ready, 'stale-or-invalid-narrative');
  assert(lock.schema_version === 1 && lock.run_id === runId && lock.plan_hash === hash(plan) &&
    lock.candidates_hash === hash(candidates) && hash(lock.upstream) === hash(ctx.upstream) &&
    validDecision(lock.approval, 'narrative') && lock.approval.plan_hash === hash(plan), 'invalid-narrative-lock');
  return { ctx, plan, lock };
}

export async function approveNarrative(workspace, runId, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'narrative'), 'explicit-narrative-approval-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    const ctx = await narrativeContext(workspace, runId);
    const { plan, candidates } = await readNarrativeDraft(ctx);
    assert(hash(plan.upstream) === hash(ctx.upstream) && validateNarrative(plan, ctx).ready, 'narrative-not-ready');
    assert(decision.plan_hash === hash(plan), 'stale-narrative-approval');
    const lock = { schema_version: 1, run_id: runId, plan_hash: hash(plan), candidates_hash: hash(candidates), upstream: ctx.upstream, approval: decision };
    const old = await optionalJson(ctx.root, 'narrative/narrative-lock.json');
    assert(!old || hash(old) === hash(lock), 'narrative-already-approved');
    await writeJson(ctx.root, 'narrative/narrative-lock.json', lock);
    return { status: 'narrative_locked', narrative_lock_hash: hash(lock) };
  });
}

function validateRegions(regions, content, seen = new Set(), depth = 0) {
  assert(depth <= 4 && Array.isArray(regions) && regions.length > 0 && regions.length <= 12, 'invalid-region-tree');
  const refs = new Set();
  for (const region of regions) {
    assert(record(region) && identifier(region.region_id) && !seen.has(region.region_id), 'invalid-region-id');
    seen.add(region.region_id);
    assert(['group', 'title', 'conclusion', 'body', 'visual', 'chart', 'metric', 'evidence', 'source', 'action'].includes(region.role) &&
      Number.isFinite(region.weight) && region.weight > 0 && region.weight <= 100, 'invalid-semantic-region');
    assert(Object.keys(region).every(k => ['region_id', 'role', 'weight', 'content_refs', 'children'].includes(k)), 'pixel-layout-forbidden');
    if (region.children) {
      assert(region.role === 'group', 'children-require-group');
      for (const ref of validateRegions(region.children, content, seen, depth + 1)) refs.add(ref);
    } else {
      assert(Array.isArray(region.content_refs) && region.content_refs.length && region.content_refs.every(r => Object.hasOwn(content, r)), 'invalid-region-content-reference');
      for (const ref of region.content_refs) refs.add(ref);
    }
  }
  return refs;
}

export function validatePageSpecs(pages, plan, ctx) {
  rejectCredentials(pages);
  assert(Array.isArray(pages) && pages.length === plan.pages.length &&
    pages.every((p, i) => p.page_id === plan.pages[i].page_id), 'page-identity-or-order-mismatch');
  const issues = [];
  let seconds = 0;
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i], narrative = plan.pages[i];
    assert(record(page.copy) && text(page.copy.title) && text(page.copy.conclusion) && page.copy.conclusion === narrative.conclusion, 'page-copy-narrative-mismatch');
    if(narrative.visual_plan){validateVisualPlan(page.visual_plan,narrative.conclusion);assert(hash(page.visual_plan)===hash(narrative.visual_plan)&&hash(page.copy)===hash(page.visual_plan.copy),'approved-page-design-mismatch');}
    else assert(!page.visual_plan,'unapproved-page-design');
    assert(Object.keys(page.copy).every(k => ['title', 'subtitle', 'conclusion', 'body', 'caption', 'action'].includes(k)) &&
      Object.values(page.copy).every(text), 'invalid-page-copy');
    assert(['ready', 'needs-change', 'reviewed', 'accepted-with-note'].includes(page.status), 'invalid-page-review-status');
    if (page.status !== 'ready') issues.push('page-not-ready:' + page.page_id);
    for (const k of ['claim_ids', 'conflicting_claim_ids', 'dataset_ids', 'asset_ids']) assert(Array.isArray(page[k]), 'page-references-required');
    const modules = ctx.pack.modules.filter(m => narrative.module_ids.includes(m.module_id));
    assert(page.claim_ids.length && page.claim_ids.every(c => modules.some(m => m.claim_ids.includes(c)) &&
      ctx.claims.some(x => x.claim_id === c && x.status === 'verified')), 'unsupported-page-claim');
    assert(page.conflicting_claim_ids.every(c => modules.some(m => m.conflicting_claim_ids.includes(c))), 'unknown-page-conflict');
    assert(page.dataset_ids.every(d => modules.some(m => m.dataset_ids.includes(d))) &&
      page.asset_ids.every(a => modules.some(m => m.asset_ids.includes(a))), 'unassigned-page-material');
    assert(typeof page.quantitative === 'boolean', 'quantitative-flag-required');
    if (page.quantitative && !page.dataset_ids.length) issues.push('quantitative-page-needs-data:' + page.page_id);
    assert(record(page.speaker) && Array.isArray(page.speaker.points) && page.speaker.points.length >= 2 && page.speaker.points.every(text) &&
      Number.isFinite(page.speaker.seconds) && page.speaker.seconds >= narrative.seconds, 'invalid-speaker-guidance');
    if (i < pages.length - 1 && !text(page.speaker.transition)) issues.push('missing-transition:' + page.page_id);
    seconds += page.speaker.seconds;
    assert(record(page.layout) && ['stack', 'split', 'comparison', 'evidence-led', 'visual-led'].includes(page.layout.grammar) &&
      Object.keys(page.layout).every(k => ['grammar', 'regions'].includes(k)), 'invalid-layout-grammar');
    const refs = validateRegions(page.layout.regions, page.copy);
    if (Object.keys(page.copy).some(k => !refs.has(k))) issues.push('copy-without-region:' + page.page_id);
    assert(levels.includes(page.density) && levels.includes(page.visual_weight), 'invalid-page-density');
    // Conservative semantic capacity; no font-size reduction is applied to make text fit.
    if ([...Object.values(page.copy).join('')].length > 600) issues.push('text-capacity-overflow:' + page.page_id);
    if (i > 0 && page.density === 'high' && pages[i - 1].density === 'high') issues.push('consecutive-high-density:' + page.page_id);
    if (i > 0 && page.visual_weight === 'high' && pages[i - 1].visual_weight === 'high') issues.push('consecutive-high-weight:' + page.page_id);
  }
  if (seconds > ctx.requirements.brief.fields.duration_minutes.value * 60) issues.push('speaking-time-overflow');
  return { ready: issues.length === 0, issues, page_count: pages.length, seconds };
}

export function validatePageGeneration(document, ctx) {
  if (ctx.revision?.revision.request.kind === 'page') {
    assert(document?.amendment_hash === ctx.revision.revision.target['page-specs.json'].amendment_hash, 'stale-page-generation');
  }
}

export async function savePageSpecs(workspace, runId, pages) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { ctx, plan, lock } = await validateNarrativeLock(workspace, runId);
    pages=pages.map(page=>{const design=plan.pages.find(p=>p.page_id===page.page_id)?.visual_plan;return design?{...page,visual_plan:design}:page;});
    const diagnostics = validatePageSpecs(pages, plan, ctx);
    assert(!(await optionalJson(ctx.root, 'narrative/page-specs.json')), 'page-specs-already-exist');
    const document = { schema_version: 1, narrative_lock_hash: hash(lock), upstream: ctx.upstream, pages };
    await writeJson(ctx.root, 'narrative/page-specs.json', document);
    return { status: 'page_spec_review', ...diagnostics, page_specs_hash: hash(document) };
  });
}

export function proposePageOperation(current, plan, ctx, operation) {
  rejectCredentials(operation);
  assert(record(operation) && operation.schema_version === 1 && ['edit-copy', 'edit-speaker', 'set-layout', 'set-review-status'].includes(operation.type) &&
    operation.actor === 'user' && text(operation.reason) && text(operation.timestamp) && Number.isFinite(Date.parse(operation.timestamp)), 'invalid-page-operation');
    assert(operation.before_hash === hash(current), 'stale-page-operation');
    const next = structuredClone(current);
    const page = next.pages.find(p => p.page_id === operation.page_id);
    assert(page, 'unknown-page-id');
    if (operation.type === 'edit-copy') page.copy = operation.value;
    if (operation.type === 'edit-speaker') page.speaker = operation.value;
    if (operation.type === 'set-layout') page.layout = operation.value;
    if (operation.type === 'set-review-status') page.status = operation.value;
    const diagnostics = validatePageSpecs(next.pages, plan, ctx);
    assert(diagnostics.issues.every(x => x.startsWith('page-not-ready:')), 'page-operation-invalid');
    assert(hash(next) !== hash(current), 'page-operation-no-change');
    return { document: next, diagnostics, changed_page_ids: [page.page_id] };
}

export async function applyPageOperation(workspace, runId, operation) {
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    const { ctx, plan, lock } = await validateNarrativeLock(workspace, runId);
    assert(!(await optionalJson(ctx.root, 'narrative/page-spec-lock.json')), 'page-specs-already-locked');
    const current = await readJson(ctx.root, 'narrative/page-specs.json');
    validatePageGeneration(current, ctx);
    assert(current.narrative_lock_hash === hash(lock) && hash(current.upstream) === hash(ctx.upstream), 'stale-page-specs');
    const { document: next, diagnostics, changed_page_ids } = proposePageOperation(current, plan, ctx, operation);
    const before = hash(current), after = hash(next);
    await writeJson(ctx.root, 'narrative/history/pages-' + before + '.json', current);
    await writeJson(ctx.root, 'narrative/operations/' + hash(operation) + '.json', { ...operation, after_hash: after, changed_page_ids });
    await writeJson(ctx.root, 'narrative/page-specs.json', next);
    return { page_specs_hash: after, diagnostics, changed_page_ids };
  });
}

export async function approvePageSpecs(workspace, runId, decision) {
  rejectCredentials(decision);
  assert(validDecision(decision, 'page-specs'), 'explicit-page-spec-approval-required');
  const root = await runDirectory(workspace, runId);
  return withWriter(root, async () => {
    await assertNoCanvasRejections(root);
    const { ctx, plan, lock } = await validateNarrativeLock(workspace, runId);
    const document = await readJson(ctx.root, 'narrative/page-specs.json');
    validatePageGeneration(document, ctx);
    assert(document.narrative_lock_hash === hash(lock) && hash(document.upstream) === hash(ctx.upstream), 'stale-page-specs');
    assert(validatePageSpecs(document.pages, plan, ctx).ready, 'page-specs-not-ready');
    assert(decision.page_specs_hash === hash(document), 'stale-page-spec-approval');
    const locked = { schema_version: 1, run_id: runId, narrative_lock_hash: hash(lock), page_specs_hash: hash(document),
      page_hashes: Object.fromEntries(document.pages.map(p => [p.page_id, hash(p)])), upstream: ctx.upstream, approval: decision };
    const old = await optionalJson(ctx.root, 'narrative/page-spec-lock.json');
    assert(!old || hash(old) === hash(locked), 'page-specs-already-locked');
    await writeJson(ctx.root, 'narrative/page-spec-lock.json', locked);
    return { status: 'page_specs_locked', page_spec_lock_hash: hash(locked) };
  });
}

export async function validatePageSpecLock(workspace, runId) {
  const { ctx, plan, lock } = await validateNarrativeLock(workspace, runId);
  const document = await readJson(ctx.root, 'narrative/page-specs.json');
  validatePageGeneration(document, ctx);
  const locked = await readJson(ctx.root, 'narrative/page-spec-lock.json');
  assert(record(locked), 'page-spec-approval-required');
  assert(document.narrative_lock_hash === hash(lock) && hash(document.upstream) === hash(ctx.upstream) &&
    validatePageSpecs(document.pages, plan, ctx).ready, 'stale-page-specs');
  assert(locked.schema_version === 1 && locked.run_id === runId && locked.page_specs_hash === hash(document) &&
    locked.narrative_lock_hash === hash(lock) && hash(locked.upstream) === hash(ctx.upstream) &&
    validDecision(locked.approval, 'page-specs') && locked.approval.page_specs_hash === hash(document) &&
    hash(locked.page_hashes) === hash(Object.fromEntries(document.pages.map(p => [p.page_id, hash(p)]))), 'invalid-page-spec-lock');
  return { valid: true, stage: 'page_specs_locked', next_step: 'flow-05-layout', page_spec_lock_hash: hash(locked) };
}

async function main([command, workspace, runId, inputFile]) {
  assert(workspace && runId, 'workspace-and-run-required');
  if (command === 'validate') return validatePageSpecLock(workspace, runId);
  assert(inputFile, 'input-file-required');
  const input = await readJson(path.dirname(path.resolve(inputFile)), path.basename(inputFile));
  if (command === 'plan') return saveNarrative(workspace, runId, input);
  if (command === 'pages') return savePageSpecs(workspace, runId, input.pages);
  if (command === 'edit-page') return applyPageOperation(workspace, runId, input);
  if (command === 'edit-narrative') return applyNarrativeOperation(workspace, runId, input);
  throw new Error('unknown-narrative-command');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then(x => process.stdout.write(JSON.stringify(x, null, 2) + '\n')).catch(e => {
    process.stderr.write(JSON.stringify({ error: failureCode(e) }) + '\n'); process.exitCode = 1;
  });
}
