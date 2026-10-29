import { assert, hash, optionalJson, readJson } from '../../_shared/scripts/run-files.mjs';
import { validDecision } from '../../ppt-research/scripts/research.mjs';

export const revisionStateFile = 'narrative/revision-state.json';
export const laterWorkflowLocks = ['layout-lock.json', 'final-image-lock.json', 'editable-ppt-lock.json', 'delivery-lock.json',
  'imagegen/layout/layout-lock.json', 'imagegen/final/final-image-lock.json',
  'editable-ppt/editable-ppt-lock.json', 'delivery/delivery-lock.json'];
export const revisionFiles = [
  'narrative-plan.json', 'narrative-lock.json', 'page-specs.json', 'page-spec-lock.json',
  'reuse-source.json',
];

export async function readRevisionState(root) {
  const state = await optionalJson(root, revisionStateFile);
  if (!state) return null;
  assert(state.schema_version === 1 && ['pending', 'complete'].includes(state.status) &&
    /^[a-f0-9]{64}$/.test(state.revision_hash), 'invalid-narrative-revision-state');
  let revision, cursor = state.revision_hash;
  const seen = new Set();
  while (cursor !== null) {
    assert(/^[a-f0-9]{64}$/.test(cursor) && !seen.has(cursor), 'invalid-narrative-revision-chain');
    seen.add(cursor);
    const item = await readJson(root, 'narrative/revisions/' + cursor + '.json');
    assert(hash(item) === cursor && item.schema_version === 1 &&
      validDecision(item.decision, 'narrative-revision') && item.decision.review_hash === hash(item.review) &&
      item.review.source_hash === hash(item.source) && item.review.target_hash === hash(item.target) &&
      item.review.request_hash === hash(item.request) &&
      hash(Object.keys(item.target).sort()) === hash([...revisionFiles].sort()) &&
      hash(Object.keys(item.source).sort()) === hash([...revisionFiles].sort()), 'invalid-narrative-revision-record');
    revision ??= item;
    cursor = item.previous_revision_hash;
  }
  return { state, revision };
}

export async function guardNarrativeRevision(root) {
  const current = await readRevisionState(root);
  assert(!current || current.state.status === 'complete', 'narrative-revision-recovery-required');
  return current;
}

export async function readRevisionSnapshot(root) {
  const snapshot = {};
  for (const name of revisionFiles) snapshot[name] = await optionalJson(root, 'narrative/' + name);
  return snapshot;
}

export function planPageReuse(before, after, document) {
  const globalChange = ['candidate_id', 'framework', 'core_message'].some(k => hash(before[k]) !== hash(after[k]));
  const signature = (plan, index) => {
    const page = plan.pages[index];
    const neighbor = p => p ? { page_id: p.page_id, conclusion: p.conclusion, role: p.role, section_id: p.section_id } : null;
    return hash({ page, section: plan.sections.find(s => s.section_id === page.section_id),
      previous: neighbor(plan.pages[index - 1]), next: neighbor(plan.pages[index + 1]) });
  };
  const reusable = [], reviewRequired = [], newPages = [];
  after.pages.forEach((page, index) => {
    const previous = before.pages.findIndex(p => p.page_id === page.page_id);
    const spec = document.pages.find(p => p.page_id === page.page_id);
    if (!spec || previous < 0) newPages.push(page.page_id);
    else if (!globalChange && spec.status === 'ready' && signature(before, previous) === signature(after, index)) reusable.push(spec);
    else reviewRequired.push(page.page_id);
  });
  return { reusable_pages: reusable, reusable_page_ids: reusable.map(p => p.page_id),
    review_required_page_ids: reviewRequired, new_page_ids: newPages,
    removed_page_ids: before.pages.filter(p => !after.pages.some(n => n.page_id === p.page_id)).map(p => p.page_id) };
}
