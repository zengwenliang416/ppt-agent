// Presentation only: the original IDs remain the complete approval authority.
export const limitationCategories = Object.freeze({
  sources: { title: '来源与核验范围', summary: '按所列来源归因，保留证据的核验范围与独立性限制。' },
  data: { title: '数据口径与差异', summary: '采用列明的数据口径，保留差异、计算条件和适用边界。' },
  uncertainty: { title: '结论与不确定性', summary: '保留结论中的不确定性，区分观测、推断和讲者归纳。' },
  assets: { title: '素材与使用条件', summary: '遵守列明的素材使用范围、署名和图像属性说明。' },
  scope: { title: '内容与适用范围', summary: '按列出的内容范围和限制使用，不扩大其适用含义。' },
  other: { title: '其他使用限制', summary: '按下方明细中列出的限制和建议表述使用。' },
});

export function reviewLimitations(accept) {
  if (!accept.length) return null;
  const groups = [];
  for (const [category, spec] of Object.entries(limitationCategories)) {
    const matching = accept.filter(item => (Object.hasOwn(limitationCategories, item.category) ? item.category : 'other') === category);
    if (!matching.length) continue;
    const unique = new Map();
    for (const item of matching) {
      // Merge only identical wording; never summarize away distinct qualifications.
      const key = item.label.trim().replace(/\s+/g, ' ');
      const existing = unique.get(key);
      if (existing) existing.ids.push(item.id);
      else unique.set(key, { ids: [item.id], label: item.label, description: item.description ?? item.label, safer_wording: item.safer_wording ?? '' });
    }
    groups.push({ category, ...spec, record_count: matching.length, entries: [...unique.values()] });
  }
  return { record_count: accept.length, detail_count: groups.reduce((n,g)=>n+g.entries.length,0), groups,
    confirmation_label: '我接受本次全部 ' + accept.length + ' 条限制，并同意按上述范围用于本次演示。' };
}
