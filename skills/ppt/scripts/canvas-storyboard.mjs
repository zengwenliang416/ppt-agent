import { displayedDesign, sourceDisplay } from '../../_shared/scripts/source-display.mjs';
import { storyboardScene } from '../../_shared/scripts/storyboard-scene.mjs';
import { validateLayoutSystem } from '../../ppt-imagegen/scripts/layout-tokens.mjs';
import { validateVisualPlan, visualPlanPrompt } from '../../_shared/scripts/page-visual-plan.mjs';
import { hash } from '../../_shared/scripts/run-files.mjs';

const fallback = { font_family: 'Arial Unicode MS', font_sizes: { title: 44, body: 28, source: 16 },
  colors: { paper: '#F4F6FA', ink: '#28354B', accent: '#456ED5' }, margin: 48, gap: 16 };
const roles = { setup: '开场', tension: '提出问题', proof: '证据与体验', climax: '核心结论', resolution: '回应与方案', action: '下一步行动' };

// Read-only projection: illustrative storyboard geometry never becomes a page spec or approval.
export function canvasStoryboard(plan, specs, direction) {
  const system = direction?.system ?? fallback;
  validateLayoutSystem(system);
  return { kind: specs ? 'layout-sketch' : 'narrative-storyboard', width: 1280, height: 720,plan_hash:hash(plan),
    style_name: direction?.name ?? '中性规划示意', system,
    pages: plan.pages.map((page, index) => {
      const spec = specs?.pages.find(item => item.page_id === page.page_id);
      const detail = { page_id: page.page_id, number: index + 1, title: spec?.copy.title ?? page.conclusion,
        conclusion: page.conclusion, section: plan.sections.find(s => s.section_id === page.section_id)?.title ?? '',
        role: roles[page.role] ?? page.role, seconds: spec?.speaker.seconds ?? page.seconds,
        summary: page.summary ?? '', transition: spec?.speaker.transition ?? '',
        next_title: plan.pages[index + 1]?.conclusion ?? '演示结束' };
      const design=spec?.visual_plan??page.visual_plan;
      if(design){validateVisualPlan(design,page.conclusion);const displayed=displayedDesign(design);return {...detail,kind:'page-generation-plan',label:'低画质生成方案 · 待生成效果图（结构草图，未正式渲染）',design,design_hash:hash(design),source_display:sourceDisplay(design),displayed_design:displayed,structured_scene:storyboardScene(displayed.structured_objects,system),copy:displayed.copy,prompt:visualPlanPrompt(design,system,direction),
        regions:displayed.regions.map(region=>({...region,text:region.role==='visual'?region.description:region.content_refs.map(ref=>displayed.copy[ref]).join('\n')}))};}
      return { ...detail, kind: 'narrative-storyboard', label: '叙事构想示意 · 区域位置尚未定稿',
        regions: [],pending_design:true };
    }) };
}
