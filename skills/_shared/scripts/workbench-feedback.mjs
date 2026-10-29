import { assert, hash, readJson, optionalJson } from './run-files.mjs';

// User feedback remains actionable until an explicit, evidence-bound resolution.
export async function readWorkbenchFeedback(root) {
  const state = await optionalJson(root, 'workbench/feedback.json') ?? { schema_version: 1, items: [] };
  assert(state.schema_version === 1 && Array.isArray(state.items) && state.items.length <= 1000, 'invalid-workbench-feedback');
  for (const item of state.items) {
    assert(['style', 'mark', 'review'].includes(item.kind) && ['open', 'resolved', 'superseded'].includes(item.status), 'invalid-workbench-feedback-item');
    const original = await readJson(root, 'workbench/requests/' + item.id + '.json');
    assert(hash(original) === item.id && hash(item.request) === item.id, 'workbench-feedback-history-changed');
    assert(item.kind === original.kind && item.page_id === (original.page_id ?? null) && item.stage === (original.stage ?? null), 'workbench-feedback-target-changed');
    if (item.status !== 'open') {
      const resolution = await readJson(root, 'workbench/resolutions/' + item.resolution_hash + '.json');
      assert(hash(resolution) === item.resolution_hash && resolution.item_id === item.id, 'workbench-feedback-resolution-changed');
    }
  }
  return state;
}

export async function assertNoWorkbenchMarks(root, stage = null) {
  const state = await readWorkbenchFeedback(root);
  assert(!state.items.some(i => i.kind === 'mark' && i.status === 'open' && (!stage || i.stage === stage)), 'workbench-image-feedback-unresolved');
}

export async function assertNoCanvasRejections(root) {
  const state = await readWorkbenchFeedback(root);
  assert(!state.items.some(i => i.kind === 'review' && i.status === 'open' && i.request.decision === 'request-changes'), 'canvas-changes-requested');
}
