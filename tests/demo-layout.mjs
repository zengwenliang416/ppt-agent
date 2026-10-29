import { layoutFixture, system } from './fixtures/layout.mjs';
import { prepareLayoutCalibration } from '../skills/ppt-imagegen/scripts/layout-preview.mjs';

// Explicit synthetic fixture: no business approval, real research or paid Provider call.
const c = await layoutFixture({ after() {} });
const output = await prepareLayoutCalibration(c.workspace, c.runId, system, {
  node_modules: process.env.PPT_AGENT_NODE_MODULES, font_file: process.env.PPT_AGENT_TEST_FONT,
});
console.log(JSON.stringify({ workspace: c.workspace, synthetic: true, ...output }, null, 2));
