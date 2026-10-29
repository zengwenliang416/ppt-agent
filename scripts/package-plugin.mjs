import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { repository,validatePlugin,filesUnder,roots,sha256 } from './plugin-files.mjs';

const output=process.argv[2];
if(!output||!path.isAbsolute(output))throw new Error('Usage: node scripts/package-plugin.mjs NEW_ABSOLUTE_OUTPUT_DIRECTORY');
const plugin=await validatePlugin(),files=await filesUnder(repository,roots);
await fs.mkdir(output);const staged=path.join(output,'ppt-agent');await fs.mkdir(staged);
for(const item of files){const dest=path.join(staged,item.path);await fs.mkdir(path.dirname(dest),{recursive:true});await fs.copyFile(path.join(repository,item.path),dest);if(sha256(await fs.readFile(dest))!==item.sha256)throw new Error('package-copy-changed:'+item.path);}
const manifest={schema_version:1,name:plugin.name,version:plugin.version,files,contains_user_runs:false,formal_release:false};
await fs.writeFile(path.join(staged,'package-manifest.json'),JSON.stringify(manifest,null,2)+'\n');
const manifestBytes=await fs.readFile(path.join(staged,'package-manifest.json'));
await fs.writeFile(path.join(staged,'SHA256SUMS'),[...files,{path:'package-manifest.json',sha256:sha256(manifestBytes)}].map(f=>f.sha256+'  '+f.path).join('\n')+'\n');
await validatePlugin(staged);
const zip=path.join(output,plugin.name+'-'+plugin.version+'.zip');
const python=process.env.PPT_AGENT_PYTHON??path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3');
const code=`import pathlib,sys,zipfile
root=pathlib.Path(sys.argv[1])
with zipfile.ZipFile(sys.argv[2],'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as archive:
 for p in sorted(root.rglob('*')):
  if p.is_file():
   info=zipfile.ZipInfo('ppt-agent/'+str(p.relative_to(root)),date_time=(1980,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=(0o100644 << 16);archive.writestr(info,p.read_bytes())
with zipfile.ZipFile(sys.argv[2]) as archive:
 assert archive.testzip() is None
`;
const result=spawnSync(python,['-B','-c',code,staged,zip],{encoding:'utf8'});
if(result.status!==0)throw new Error('package-zip-validation-failed:'+result.stderr);
const receipt={schema_version:1,plugin,files:files.length,archive:zip,archive_sha256:sha256(await fs.readFile(zip)),source:staged,formal_release:false};
await fs.writeFile(path.join(output,'package-receipt.json'),JSON.stringify(receipt,null,2)+'\n');
console.log(JSON.stringify(receipt));
