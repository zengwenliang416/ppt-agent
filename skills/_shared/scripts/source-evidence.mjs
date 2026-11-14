import { assert } from './run-files.mjs';

// Compact numbered citations and the complete evidence map are one contract.
// The numbers are stable within the frozen source catalogue, not page order.
export function pageSourceEvidence(ctx, page) {
  const claims = (ctx.claims ?? []).filter(c => [...page.claim_ids, ...page.conflicting_claim_ids].includes(c.claim_id));
  const datasets = (ctx.pack?.datasets ?? []).filter(d => page.dataset_ids.includes(d.dataset_id));
  const assets = (ctx.pack?.inventory ?? []).filter(a => page.asset_ids.includes(a.asset_id));
  const ids = new Set([...claims.flatMap(c => [...c.supporting, ...c.contradicting]), ...datasets.flatMap(d => d.source_ids)]);
  for (const asset of assets) for (const source of ctx.sources) {
    if (asset.source === source.source_id || asset.source === source.location) ids.add(source.source_id);
  }
  assert([...ids].every(id => ctx.sources.some(s => s.source_id === id)), 'citation-source-missing');
  return ctx.sources.flatMap((s, index) => ids.has(s.source_id) ? [{
    source_id: s.source_id, label: `[${index + 1}]`, title: s.title ?? s.source_id,
    location: s.location ?? s.url ?? '', publisher: s.publisher ?? '',
    claim_ids: claims.filter(c => [...c.supporting, ...c.contradicting].includes(s.source_id)).map(c => c.claim_id),
    dataset_ids: datasets.filter(d => d.source_ids.includes(s.source_id)).map(d => d.dataset_id),
    asset_ids: assets.filter(a => [s.source_id, s.location].includes(a.source)).map(a => a.asset_id)
  }] : []);
}

function sourceName(source) {
  if (source.publisher && [...source.publisher].length <= 28) return source.publisher;
  try { return new URL(source.location).hostname.replace(/^www\./, ''); }
  catch { return source.source_id; }
}

export function citationCandidates(evidence) {
  if (!evidence.length) return ['来源：本页无外部引用'];
  const detailed = evidence.map(s => s.label + ' ' + sourceName(s)).join(' · ');
  // Coalesce only consecutive indices. Every reference remains addressable;
  // full titles, locations, claim links and data links remain in source_evidence.
  const numbers = evidence.map(s => Number(s.label.slice(1, -1)));
  const ranges = [];
  for (let i = 0; i < numbers.length; i++) {
    const start = numbers[i]; let end = start;
    while (numbers[i + 1] === end + 1) end = numbers[++i];
    ranges.push(start === end ? `[${start}]` : `[${start}–${end}]`);
  }
  return ['来源：' + detailed + '；完整题名、链接与证据映射见备注',
    '来源：' + ranges.join('、') + '；完整题名、链接与证据映射见备注'];
}
