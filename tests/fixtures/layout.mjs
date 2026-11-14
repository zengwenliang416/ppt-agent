import { setup } from './material.mjs';
import { buildMaterialPack } from '../../skills/ppt-content/scripts/material-pack.mjs';
import { saveNarrative, approveNarrative, savePageSpecs, approvePageSpecs } from '../../skills/ppt-content/scripts/narrative.mjs';

export const system = { font_family: 'Arial Unicode MS', font_sizes: { title: 40, body: 26, source: 16 },
  colors: { paper: '#f6f1e8', ink: '#24323c', accent: '#c35c43' }, margin: 48, gap: 16 };
const approve = (scope, fields) => ({ scope, decision: 'approve', approved_by: 'user', approved_at: new Date().toISOString(),
  user_message_ref: 'synthetic:layout-fixture-only', ...fields });

export async function layoutFixture(t, preparePages = () => {}, beforeMaterials = async () => {}, prepareDesigns = () => {}) {
  const c = await setup(t);
  await beforeMaterials(c);
  await buildMaterialPack(c.workspace, c.runId, c.input);
  const titles = ['为什么需要改变', '证据支持什么', '关键结论是什么', '如何推进实施', '下一步行动'];
  const plan = { candidate_id: 'recommended', framework: 'pyramid', core_message: '合成布局测试，不是业务资料或实际批准。', rationale: '从证据到行动',
    sections: [{ section_id: 'main', title: 'Main' }], pages: ['setup', 'proof', 'climax', 'resolution', 'action'].map((role, i) => ({
      page_id: 'page-' + (i + 1), section_id: 'main', role, conclusion: titles[i] + '：示例结论', seconds: 60, module_ids: ['core'],
    })) };
  const pages = plan.pages.map((p, i) => ({ page_id: p.page_id, copy: { title: titles[i], conclusion: p.conclusion,
    body: '这是批准页面规格的示例正文。示例数值为 72 次、17.0 千米。模型须准确绘制全部文字和数值。' },
    status: 'ready', claim_ids: ['claim-one'], conflicting_claim_ids: [], dataset_ids: [], asset_ids: [], quantitative: false,
    speaker: { seconds: 60, points: ['说明依据', '解释含义'], transition: '继续下一页' }, density: 'low', visual_weight: 'medium',
    layout: { grammar: 'stack', regions: [{ region_id: 'heading', role: 'title', weight: 1, content_refs: ['title'] },
      { region_id: 'conclusion', role: 'conclusion', weight: 1, content_refs: ['conclusion'] },
      { region_id: 'body', role: 'body', weight: 3, content_refs: ['body'] }] } }));
  preparePages(pages);
  for(const [index,page] of pages.entries()) {
    page.visual_plan = {schema_version:1,intent:'Explain the evidence and next action',
      visual_direction:'Synthetic quiet background',negative_prompt:['unrequested watermarks','invented data'],
      structured_objects:[],copy:{...page.copy},regions:[
        {region_id:'heading',role:'title',x:48,y:88,width:620,height:64,description:'Heading',content_refs:['title']},
        {region_id:'conclusion',role:'conclusion',x:48,y:168,width:620,height:96,description:'Conclusion',content_refs:['conclusion']},
        {region_id:'body',role:'body',x:48,y:280,width:620,height:280,description:'Exact body',content_refs:['body']},
        {region_id:'visual',role:'visual',x:720,y:88,width:512,height:472,description:'主视觉与结构对象区域',content_refs:[]}
      ]};
    plan.pages[index].visual_plan=page.visual_plan;
  }
  prepareDesigns(pages);
  const planned = await saveNarrative(c.workspace, c.runId, { candidates: [plan], selected_candidate_id: 'recommended' });
  await approveNarrative(c.workspace, c.runId, approve('narrative', { plan_hash: planned.plan_hash }));
  const saved = await savePageSpecs(c.workspace, c.runId, pages);
  await approvePageSpecs(c.workspace, c.runId, approve('page-specs', { page_specs_hash: saved.page_specs_hash }));
  return { ...c, pages, saved };
}
