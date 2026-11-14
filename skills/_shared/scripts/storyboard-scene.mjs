import { hash } from './run-files.mjs';
import { validateStructuredObjects } from './page-visual-plan.mjs';
import { structuredScene } from './structured-scene.mjs';

// The storyboard is a design sketch, not the data renderer. Preserve each
// approved object box while stating which material still needs resolution.
// Never infer chart values or open photo assets while rendering this UI.
export function storyboardScene(objects, system) {
  validateStructuredObjects(objects);
  const placeholders = [];
  const sketch = objects.map(item => {
    const bound = item.type === 'chart' || item.type === 'picture' || item.type === 'table' && item.dataset_id;
    if (!bound) return item;
    const kind = item.type === 'chart' ? (item.chart_type === 'line' ? '折线图' : '柱状图') : item.type === 'table' ? '数据表' : '照片';
    const reference = item.dataset_id ?? item.asset_id;
    const label = `${item.label}\n${kind}位置示意 · 待解析${item.type === 'picture' ? '照片素材' : '数据'}\n引用：${reference}`;
    placeholders.push({ id: item.id, type: item.type, reference, reason: 'material-not-resolved-in-storyboard' });
    const { id, x, y, width, height } = item;
    return { id, type: 'flow-node', label, x, y, width, height };
  });
  // UI metadata intentionally sits outside the sealed production scene, so a
  // sketch cannot pass the formal scene hash gate or impersonate a preparation.
  return { ...structuredScene(sketch, system), illustrative_only: true,
    source_objects_hash: hash(objects), placeholders };
}
