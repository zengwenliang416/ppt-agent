import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { normalizeDataset } from '../../skills/ppt-content/scripts/material-pack.mjs';
import { loadImageDecoder } from '../../skills/ppt-imagegen/scripts/images-provider.mjs';
import { system } from './layout.mjs';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

export async function createDataSceneFixture(root){
  const sharp=loadImageDecoder(process.env.PPT_AGENT_NODE_MODULES),font_file=process.env.PPT_AGENT_TEST_FONT;
  const photo=await sharp({create:{width:400,height:300,channels:3,background:'#347966'}}).jpeg().toBuffer();
  const source_hash=sha(photo),source_file='materials/snapshots/photo-'+source_hash+'.jpg';
  await fs.mkdir(path.join(root,'materials/snapshots'),{recursive:true});await fs.writeFile(path.join(root,source_file),photo);
  const data={dataset_id:'measures',version:1,definition:'Synthetic distances',units:'mixed; see column_units',column_units:{distance:'m',duration:'s'},time_range:'synthetic',fact_cutoff:'2024-12-31T23:59:59Z',missing_policy:'keep-null',verification:{status:'source-verified',evidence_ref:'synthetic-only'},claim_ids:['c'],source_ids:['s'],columns:['stage','distance','duration'],original_rows:[{stage:'A',distance:0,duration:0},{stage:'B',distance:12,duration:3},{stage:'C',distance:null,duration:null},{stage:'D',distance:24,duration:6}],transformations:[]};
  const dataset=normalizeDataset(data,new Map([['c',{status:'verified',supporting:['s']}]]),new Map([['s',{}]]));
  const objects=[
    {id:'trend',type:'chart',label:'距离序列',chart_type:'line',dataset_id:'measures',category_column:'stage',category_label:'样本',value_label:'距离',series:[{column:'distance',label:'距离'}],x:40,y:80,width:560,height:310},
    {id:'bars',type:'chart',label:'距离对照',chart_type:'bar',dataset_id:'measures',category_column:'stage',category_label:'样本',value_label:'距离',series:[{column:'distance',label:'距离'}],x:650,y:80,width:560,height:310},
    {id:'values',type:'table',label:'源值与单位',dataset_id:'measures',columns:['stage','distance'],column_labels:['样本','距离'],row_indices:[0,1,3],x:40,y:420,width:560,height:180},
    {id:'photo',type:'picture',label:'独立照片',asset_id:'photo',fit:'contain',x:650,y:420,width:250,height:180},
    {id:'formula',type:'formula',label:'可编辑公式',expression:'均值 = (0 + 12 + 24) / 3 = 12 m',x:930,y:420,width:290,height:180}
  ];
  const ctx={root,pack:{datasets:[dataset],inventory:[{asset_id:'photo',content_hash:source_hash,permissions:{local_analysis:true,final_embed:true},license:'authorized',sensitivity:'public',owner:'Fixture',source:'synthetic-only',credit_line:'本地测试图',classification:'synthetic-test-image'}],snapshots:[{asset_id:'photo',source_hash,snapshot_hash:source_hash,file:source_file}]}};
  const page={dataset_ids:['measures'],asset_ids:['photo'],quantitative:true,visual_plan:{structured_objects:objects}};
  return {ctx,page,system,rt:{sharp,font_file},source_file,data};
}

