import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { assertFullPage, assertProviderAssetPermissions, fullPageContent, multipartText } from '../skills/_shared/scripts/full-page-contract.mjs';

test('legacy output contracts cannot be reused as model full-page evidence', () => {
  for (const value of [{}, {pipeline_contract:'visual-layer-v1'}, {pipeline_contract:'full-slide'}]) {
    assert.throws(()=>assertFullPage(value), /full-page-contract-mismatch-replan-required/);
  }
  assertFullPage({pipeline_contract:'full-page-text-v1'});
});

test('assets embedded inside a reference PNG require explicit Provider-reference permission', async t => {
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'ppt-reference-permission-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  await fs.mkdir(path.join(root,'materials'));
  const file=path.join(root,'materials/asset-usage-policy.json');
  const policy={asset_id:'photo',permissions:{local_analysis:true,final_embed:true,provider_reference:false},sensitivity:'public',license:'authorized'};
  await fs.writeFile(file,JSON.stringify([policy]));
  await assert.rejects(assertProviderAssetPermissions(root,{asset_ids:['photo']}), /provider-reference-asset-permission-required:photo/);
  await fs.writeFile(file,JSON.stringify([{...policy,permissions:{...policy.permissions,provider_reference:true}}]));
  await assertProviderAssetPermissions(root,{asset_ids:['photo']});
  await assert.rejects(assertProviderAssetPermissions(root,{asset_ids:['missing']}), /provider-reference-asset-permission-required:missing/);
  await fs.writeFile(file,JSON.stringify([{...policy,permissions:{...policy.permissions,provider_reference:true},sensitivity:'private'}]));
  await assert.rejects(assertProviderAssetPermissions(root,{asset_ids:['photo']}), /provider-reference-asset-permission-required:photo/);
});

test('multipart wire text policy is explicit and idempotent', () => {
  const source='中文标题\n72 次\r\n17.0 千米';
  assert.equal(multipartText(source),'中文标题\r\n72 次\r\n17.0 千米');
  assert.equal(multipartText(multipartText(source)),multipartText(source));
});


test('local source locations remain in the authoritative recipe but are excluded from Provider metadata', () => {
  const recipe={copy:{title:'准确文案 "逐字保留"'},text_layers:[{id:'citations',text:'来源：[1] 用户材料'}],
    source_evidence:[{source_id:'local',label:'[1]',title:'用户材料',location:'/Users/example/Documents/资料 "原件".pdf'},
      {source_id:'public',label:'[2]',title:'公开来源',location:'https://example.com/paper'}],
    structured_scene:{scene_hash:'a'.repeat(64),pictures:[{id:'photo',source_file:'materials/snapshots/photo.png',source:'/Users/example/photo.png',credit:'用户提供',caption:'精确图注'}]}};
  const original=JSON.stringify(recipe),content=fullPageContent(recipe),prompt=JSON.stringify(content);
  assert.equal(JSON.stringify(recipe),original);
  assert(!prompt.includes('/Users/')&&!prompt.includes('materials/snapshots/'));
  assert.equal(content.copy.title,recipe.copy.title);
  assert.equal(content.source_evidence[0].location_scope,'local-not-transmitted');
  assert.equal(content.source_evidence[1].location,'https://example.com/paper');
  assert.equal(content.structured_scene.pictures[0].credit,'用户提供');
});
