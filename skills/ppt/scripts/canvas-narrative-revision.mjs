import { assert, hash, optionalJson, runDirectory, failureCode, record } from '../../_shared/scripts/run-files.mjs';
import { previewNarrativeRevision } from './amend-narrative.mjs';
import { readRevisionState } from '../../ppt-content/scripts/narrative-revision-files.mjs';

export const revisionReviewFile = 'narrative/revision-review.json';

function fieldChanges(before, after, field = '') {
  if(hash(before??null)===hash(after??null))return [];
  if(record(before)&&record(after))return [...new Set([...Object.keys(before),...Object.keys(after)])]
    .flatMap(key=>fieldChanges(before[key],after[key],field?field+'.'+key:key));
  if(Array.isArray(before)&&Array.isArray(after)){
    const key=['id','region_id'].find(k=>[...before,...after].length&&[...before,...after].every(v=>record(v)&&typeof v[k]==='string')&&
      [before,after].every(values=>new Set(values.map(v=>v[k])).size===values.length));
    if(key){
      const ids=[...new Set([...before,...after].map(v=>v[key]))];
      const changes=ids.flatMap(id=>fieldChanges(before.find(v=>v[key]===id),after.find(v=>v[key]===id),field+'['+id+']'));
      if(hash(before.map(v=>v[key]))!==hash(after.map(v=>v[key])))changes.push({path:field+'.order',before:before.map(v=>v[key]),after:after.map(v=>v[key])});
      return changes;
    }
  }
  return [{path:field,before:before??null,after:after??null}];
}

// A read-only projection of the official proposal. Never infer authorization
// from the presence of the preview or from a browser draft.
export async function canvasNarrativeRevision(workspace, runId) {
  const root = await runDirectory(workspace, runId), proposal = await optionalJson(root, revisionReviewFile);
  if (!proposal) return null;
  try {
    assert(record(proposal.review) && proposal.review.run_id === runId, 'revision-run-mismatch');
    assert(proposal.review_hash === hash(proposal.review) && proposal.review.source_hash === hash(proposal.source) &&
      proposal.review.target_hash === hash(proposal.target) && proposal.review.request_hash === hash(proposal.request), 'invalid-revision-preview');
    const state = await readRevisionState(root);
    const applied = state?.revision.review && hash(state.revision.review) === proposal.review_hash;
    if (applied) assert(state.state.status === 'complete', 'narrative-revision-recovery-required');
    else {
      const current = await previewNarrativeRevision(workspace, runId, proposal.request);
      assert(hash(current) === hash(proposal), 'stale-revision-preview');
    }
    const file = proposal.request.kind === 'narrative' ? 'narrative-plan.json' : 'page-specs.json';
    const before = proposal.source[file].pages, after = proposal.target[file].pages;
    const ids = [...new Set([...before, ...after].map(p => p.page_id))];
    const changes = ids.flatMap(page_id => {
      const a = before.find(p => p.page_id === page_id) ?? null, b = after.find(p => p.page_id === page_id) ?? null;
      const moved=before.findIndex(p=>p.page_id===page_id)!==after.findIndex(p=>p.page_id===page_id);
      if (hash(a) === hash(b) && !moved) return [];
      return [{ page_id, before: a, after: b, field_changes:fieldChanges(a,b), changed_fields: [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])]
        .filter(k => hash(a?.[k] ?? null) !== hash(b?.[k] ?? null)).concat(moved?['page_order']:[]) }];
    });
    return { proposal, proposal_hash: hash(proposal), view: { status: applied ? 'applied' : 'ready',
      review_hash: proposal.review_hash, request_hash: proposal.review.request_hash, reason: proposal.request.operation.reason,
      kind: proposal.request.kind, impact: proposal.review.impact, changes,
      preserved: { upstream: true, history: true, unchanged_page_ids: ids.filter(id => !changes.some(p => p.page_id === id)) },
      source_plan: proposal.source[file], target_plan: proposal.target[file] } };
  } catch (error) {
    return { proposal_hash: hash(proposal), view: { status: 'blocked', review_hash: proposal.review_hash ?? null,
      reason: proposal.request?.operation?.reason ?? '', error: failureCode(error) } };
  }
}
