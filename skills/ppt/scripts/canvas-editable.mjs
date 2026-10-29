import { assertNoCanvasRejections } from '../../_shared/scripts/workbench-feedback.mjs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assert, hash, runDirectory, withWriter } from '../../_shared/scripts/run-files.mjs';
import { editableEnvelopeInWriter } from '../../ppt-slide/scripts/prepare-ppt-agent-run.mjs';
import { withLayoutReadPass } from '../../ppt-imagegen/scripts/layout-read-pass.mjs';

export async function editablePageReview(workspace,runId,pageId,decision=null,options={}) {
  assert(typeof pageId==='string'&&/^[a-z0-9][a-z0-9-]{0,79}$/.test(pageId),'invalid-editable-page-id');
  const root=await runDirectory(workspace,runId),runtime=fileURLToPath(new URL('../../ppt-slide/cli/editppt/runtime/',import.meta.url));
  return withWriter(root,async()=>{
    if(decision)await assertNoCanvasRejections(root);
    const before=await withLayoutReadPass(()=>editableEnvelopeInWriter(workspace,runId,options));
    const code='import sys,json;sys.path.insert(0,sys.argv[1]);from ppt_agent_render import inspect_render;from ppt_agent_visual_review import approve_page,PAGE_CHECKS;from office_render import fingerprint;from pathlib import Path;r,p=sys.argv[2:4];d=json.load(sys.stdin);result=approve_page(r,p,d) if d else None;_,out,receipt,_=inspect_render(r,p);print(json.dumps({"render_id":receipt["render_id"],"review_hash":fingerprint(receipt),"issues":receipt["audit"]["issues"],"required_checks":PAGE_CHECKS,"synthetic":receipt["basis"]["synthetic"],"approved":(Path(r)/"pages"/p/"visual-approval.json").exists(),"result":result}))';
    const result=await new Promise((resolve,reject)=>{
      const child=spawn(options.python??process.env.PPT_AGENT_PYTHON??'python3',['-B','-c',code,runtime,path.join(root,'editable-ppt'),pageId],{stdio:['pipe','pipe','pipe']});let out='',err='';
      child.stdout.on('data',b=>out=(out+b).slice(-200000));child.stderr.on('data',b=>err=(err+b).slice(-3000));child.on('error',()=>reject(Error('editable-python-runtime-required')));child.stdin.on('error',()=>{});
      child.on('close',status=>{if(status!==0)return reject(Error(err.match(/ValueError: ([a-z0-9-]+)/)?.[1]??'editable-page-review-failed'));try{resolve(JSON.parse(out));}catch{reject(Error('invalid-editable-page-result'));}});child.stdin.end(JSON.stringify(decision));
    });
    const after=await withLayoutReadPass(()=>editableEnvelopeInWriter(workspace,runId,options));assert(hash(before)===hash(after),'editable-upstream-changed-during-review');return result;
  });
}
