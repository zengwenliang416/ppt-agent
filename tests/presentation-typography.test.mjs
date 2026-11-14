import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { presentationTypography, typographyPrompt, inspectReferenceFont, inspectInstalledTypography } from '../skills/_shared/scripts/presentation-typography.mjs';
import { initializeRun } from '../skills/ppt/scripts/intake.mjs';
import { validateLayoutSystem } from '../skills/ppt-imagegen/scripts/layout-tokens.mjs';
import { system } from './fixtures/layout.mjs';

test('new intake distinguishes default typography from the user explicit constraints',async t=>{
  const workspace=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-typography-intake-'));t.after(()=>fs.rm(workspace,{recursive:true,force:true}));
  const result=await initializeRun({workspace,runId:'typography',input:{text:'生成讲解型 PPT',intent:'new-deck',reason:'用户请求新建'}});
  const request=JSON.parse(await fs.readFile(path.join(result.run_dir,'request.json'),'utf8'));
  assert.deepEqual(request.explicit_constraints,[]);
  assert.equal(request.presentation_defaults.typography.chinese_family,'Microsoft YaHei');
  assert.equal(request.presentation_defaults.typography.latin_family,'SimHei');
  assert.equal(request.presentation_defaults.typography.source,'presentation-default');
});

test('typography defaults and explicit exceptions stay separate from the reference face',()=>{
  assert.equal(presentationTypography(system).chinese_family,'Microsoft YaHei');
  assert.equal(presentationTypography(system).latin_family,'SimHei');
  const prompt=typographyPrompt(system);assert.match(prompt,/SimHei.*黑体/);assert.match(prompt,/visual approximation/);
  assert(!prompt.includes('Arial Unicode MS'));
  const configured={...system,typography:{chinese_family:'Noto Sans CJK SC',latin_family:'Noto Sans',reason:'用户指定已有开源字库',artistic_title_reason:'仅封面强调探索主题'}};
  validateLayoutSystem(configured);assert.match(typographyPrompt(configured),/Noto Sans/);
  assert.throws(()=>validateLayoutSystem({...configured,typography:{chinese_family:'Arial',latin_family:'Arial'}}),/invalid-presentation-typography/);
});

test('font inventory reports missing defaults without inventing installed families',async()=>{
  const report=await inspectInstalledTypography({directories:[],files:[]});
  assert.equal(report.fonts.chinese.status,'missing');assert.equal(report.fonts.latin.status,'missing');
  assert.equal(report.downloaded_fonts,0);
});

test('reference font metadata refuses relabeling Arial as YaHei',async()=>{
  const file=process.env.PPT_AGENT_TEST_FONT??'/System/Library/Fonts/Supplemental/Arial Unicode.ttf';
  const report=await inspectReferenceFont(file,'Arial Unicode MS');
  assert.equal(report.exact_requested_pair,false);assert.equal(report.warnings.length,2);
  assert(report.actual_families.includes('Arial Unicode MS'));
  await assert.rejects(inspectReferenceFont(file,'Microsoft YaHei'),/reference-font-family-file-mismatch/);
});

test('native OOXML and font-validation use distinct Chinese and Latin typefaces',()=>{
  const result=spawnSync(process.env.PPT_AGENT_PYTHON??'python3',['-B','tests/presentation_typography_test.py'],{encoding:'utf8'});
  assert.equal(result.status,0,result.stdout+result.stderr);assert.match(result.stderr,/OK/);
});
