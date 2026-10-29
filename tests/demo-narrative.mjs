import { setup } from './fixtures/material.mjs';
import { buildMaterialPack } from '../skills/ppt-content/scripts/material-pack.mjs';
import { saveNarrative, approveNarrative, savePageSpecs } from '../skills/ppt-content/scripts/narrative.mjs';
import { buildNarrativeReview } from '../skills/ppt-content/scripts/narrative-view.mjs';
import { startReview } from '../skills/_shared/scripts/serve-review.mjs';

// Synthetic review fixture; no private input, paid API, or real user approval.
const c = await setup({ after() {} });
await buildMaterialPack(c.workspace, c.runId, c.input);
const titles = ['为什么需要改变', '目前有哪些证据', '真正的关键结论', '怎样落地执行', '下一步采取什么行动'];
const roles = ['setup', 'proof', 'climax', 'resolution', 'action'];
const candidate = { candidate_id: 'recommended', framework: 'pyramid', rationale: '先交代问题，再展示证据，最终形成可执行建议。',
  core_message: '本地开发演示：验证叙事、内容与布局的鱼骨图评审，不代表真实业务数据。',
  sections: [{ section_id: 'main', title: '完整叙事' }],
  pages: titles.map((title, i) => ({ page_id: 'page-' + (i + 1), section_id: 'main', role: roles[i], conclusion: title + '：示例结论', seconds: 60, module_ids: ['core'] })) };
const narrativeOnly = process.argv.includes('--stage=narrative');
const alternate = { ...structuredClone(candidate), candidate_id: 'alternative', framework: 'scqa',
  rationale: '从问题与冲突展开，再用证据收束到行动建议。', core_message: '对比候选：突出问题，而不是先陈述结论。' };
const planned = await saveNarrative(c.workspace, c.runId, { candidates: narrativeOnly ? [candidate, alternate] : [candidate],
  selected_candidate_id: 'recommended', ...(narrativeOnly ? { alternatives_reason: '合成演示：比较结论先行和问题引导两种叙事。' } : {}) });
if (!narrativeOnly) {
await approveNarrative(c.workspace, c.runId, { scope: 'narrative', decision: 'approve', approved_by: 'user',
  user_message_ref: 'synthetic-demo:fixture-only', approved_at: new Date().toISOString(), plan_hash: planned.plan_hash });
await savePageSpecs(c.workspace, c.runId, candidate.pages.map((p, i) => ({
  page_id: p.page_id, copy: { title: titles[i], conclusion: p.conclusion, body: '此处承载来源明确、可以检查的示例内容。最终正文需要对应已批准的研究证据。' },
  status: 'ready', claim_ids: ['claim-one'], conflicting_claim_ids: [], dataset_ids: [], asset_ids: [], quantitative: false,
  speaker: { seconds: 60, points: ['说明本页证据', '解释结论对受众的意义'], transition: '接下来检查下一层论证' },
  layout: { grammar: 'stack', regions: [{ region_id: 'heading', role: 'title', weight: 1, content_refs: ['title'] },
    { region_id: 'conclusion', role: 'conclusion', weight: 2, content_refs: ['conclusion'] },
    { region_id: 'support', role: 'body', weight: 3, content_refs: ['body'] }] },
  density: 'low', visual_weight: 'medium'
})));
}
const offline = await buildNarrativeReview(c.workspace, c.runId);
const review = await startReview({ workspace: c.workspace, runId: c.runId });
console.log(JSON.stringify({ workspace: c.workspace, offline: offline.html, url: review.url, synthetic: true }));
process.once('SIGINT', () => review.close().then(() => process.exit(0)));
process.once('SIGTERM', () => review.close().then(() => process.exit(0)));
