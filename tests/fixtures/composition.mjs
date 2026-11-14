import http from 'node:http';
import assert from 'node:assert/strict';
import { layoutFixture, system } from './layout.mjs';
import { prepareLayoutCalibration } from '../../skills/ppt-imagegen/scripts/layout-preview.mjs';
import { planLayoutVisual, executeLayoutVisual } from '../../skills/ppt-imagegen/scripts/layout-visual.mjs';
import { loadImageDecoder } from '../../skills/ppt-imagegen/scripts/images-provider.mjs';

export const options = { font_file: process.env.PPT_AGENT_TEST_FONT, node_modules: process.env.PPT_AGENT_NODE_MODULES, fixture: true };

export async function compositionFixture(t, { interceptHttps = false, width = 1280, height = 720, prepareDesigns = () => {}, onRequest = async () => {} } = {}) {
  const c = await layoutFixture(t, () => {}, async () => {}, prepareDesigns);
  const runOptions = interceptHttps ? { ...options, fixture: false, env: { PPT_AGENT_IMAGE_API_KEY: 'synthetic-test-only' } } : options;
  const prepared = await prepareLayoutCalibration(c.workspace, c.runId, system, runOptions);
  const sharp = loadImageDecoder(options.node_modules);
  let png = await sharp({ create: { width, height, channels: 3, background: '#7eb4af' } }).png().toBuffer();
  let calls = 0;
  const server = interceptHttps ? null : http.createServer(async (req, res) => {
    for await (const _ of req) { /* Drain only this synthetic request. */ }
    calls++;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }));
  });
  if (server) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  if (interceptHttps) t.mock.method(globalThis, 'fetch', async (url, init) => {
    // Exercise production branches without opening any external connection.
    assert.equal(url, 'https://example.invalid/v1/images/edits');
    assert.equal(init.method, 'POST');
    await onRequest(url, init);
    calls++;
    return new Response(JSON.stringify({ data: [{ b64_json: png.toString('base64') }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const close = () => server ? new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }) : Promise.resolve();
  t.after(close);
  const generate = async (pageId = prepared.calibration.page_ids[0], attempt = 'initial', deckPlanHash) => {
    const input = { page_id: pageId, attempt_id: attempt, visual_direction: 'Synthetic quiet background', max_cost: 1,
      capability: { model: 'synthetic-image', qualities: ['low', 'high'], highest_quality: 'high', native_size: '1280x720', sizes: ['1280x720'],
        cost_per_image: 1, pricing_ref: 'synthetic-not-billing', evidence_ref: 'synthetic-not-provider-proof' },
      provider: { base_url: interceptHttps ? 'https://example.invalid/v1' : 'http://127.0.0.1:' + server.address().port + '/v1' },
      ...(deckPlanHash === undefined ? {} : { deck_plan_hash: deckPlanHash }) };
    const planned = await planLayoutVisual(c.workspace, c.runId, input, runOptions);
    await executeLayoutVisual(c.workspace, c.runId, input, { scope: 'layout-visual-execution', decision: 'approve', approved_by: 'user',
      approved_at: new Date().toISOString(), user_message_ref: 'synthetic:composition-test-only', job_hash: planned.job_hash,
      max_requests: 1, max_cost: 1, data_scope: planned.job.data_scope }, runOptions);
    return input;
  };
  return { ...c, prepared, sharp, generate, close, options: runOptions, get calls() { return calls; },
    recolor: async color => { png = await sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer(); } };
}
