import { compositionFixture, options } from './fixtures/composition.mjs';
import { composeLayoutPage, buildLayoutCalibrationReview } from '../skills/ppt-imagegen/scripts/layout-compose.mjs';

// Synthetic pipeline only. No real Provider, credentials, approvals or billable call.
const c = await compositionFixture({ after() {} });
try {
  const outputs = [];
  for (const id of c.prepared.calibration.page_ids) outputs.push(await composeLayoutPage(c.workspace, c.runId, { visual_input: await c.generate(id) }, options));
  const review = await buildLayoutCalibrationReview(c.workspace, c.runId, options);
  console.log(JSON.stringify({ workspace: c.workspace, synthetic: true, outputs, review: review.review, calibration_ready: review.calibration_ready }, null, 2));
} finally { await c.close(); }
