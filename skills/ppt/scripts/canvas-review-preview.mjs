import { hash } from '../../_shared/scripts/run-files.mjs';
import { workbenchSnapshot } from './workbench-model.mjs';
import { canvasDecisionContext } from './canvas-review.mjs';

// Display saved, hash-checked artifacts without running the approval validator.
// This transient view is never an approval basis or a saved offline review.
export async function canvasLayoutPreview(workspace, runId) {
  const saved = await workbenchSnapshot(workspace, runId);
  const images = saved.model.previews.layout.map(p => ({
    page_id: p.page_id, title: p.page_id + (p.placeholder ? ' · 准备稿' : ' · 已保存页面'),
    file: p.image, note: p.note, placeholder: Boolean(p.placeholder), issues: p.issues ?? [],
  }));
  return {
    stage: 'layout', phase: 'layout', title: '低画质布局', validation_pending: true,
    content_hash: hash({ kind: 'display-only-layout', snapshot_hash: saved.snapshot_hash }),
    snapshot_hash: saved.snapshot_hash, images,
    blocks: [{ title: '已保存的页面', data: '可先查看和翻页；正在核对当前版本，完成后再确认或提出意见。' }],
    checks: [], choices: [], accept: [], limitations: null, feedback: [], next_actions: [],
    locked: false, blockers: [], approval_blocked: true, can_approve: false, approval: null,
    decision_context: canvasDecisionContext('layout'),
  };
}
