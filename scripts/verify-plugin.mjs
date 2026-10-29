import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { repository,validatePlugin,filesUnder,sha256 } from './plugin-files.mjs';

const output=process.argv[2];
if(!output||!path.isAbsolute(output))throw new Error('Usage: node scripts/verify-plugin.mjs NEW_ABSOLUTE_OUTPUT_DIRECTORY');
await fs.mkdir(output); // Evidence is append-only: never overwrite an earlier run.
const bundle=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies');
const runtime={node_modules:process.env.PPT_AGENT_NODE_MODULES??path.join(bundle,'node/node_modules'),
  python:process.env.PPT_AGENT_PYTHON??path.join(bundle,'python/bin/python3'),
  font:process.env.PPT_AGENT_TEST_FONT??'/System/Library/Fonts/Supplemental/Arial Unicode.ttf'};
for(const [key,value] of Object.entries(runtime))runtime[key]=await fs.realpath(value);
const plugin=await validatePlugin();
const inputs=await filesUnder(repository,['skills','tests','scripts','.codex-plugin','.claude-plugin']);
const tests=(await fs.readdir(path.join(repository,'tests'))).filter(n=>n.endsWith('.test.mjs')).sort().map(n=>'tests/'+n);
tests.push('tests/workbench-browser.mjs','tests/workbench-live-browser.mjs');
const started=new Date().toISOString(),logFile=path.join(output,'regression.log'),log=createWriteStream(logFile,{flags:'wx'});
console.log('Running',tests.length,'test files with real Office rendering. Evidence:',output);
const child=spawn(process.execPath,['--test','--test-concurrency=2',...tests],{cwd:repository,env:{...process.env,
  PPT_AGENT_NODE_MODULES:runtime.node_modules,PPT_AGENT_PYTHON:runtime.python,PPT_AGENT_TEST_FONT:runtime.font,
  PPT_AGENT_TEST_OFFICE_RENDER:'1',PPT_AGENT_STRUCTURED_EVIDENCE:path.join(output,'structured-office'),PPT_AGENT_MATERIAL_EVIDENCE:path.join(output,'material-browser')}});
child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
const exitCode=await new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',resolve);});
await new Promise(resolve=>log.end(resolve));
const text=await fs.readFile(logFile,'utf8'),count=key=>Number(text.match(new RegExp('^# '+key+' (\\d+)$','m'))?.[1]??NaN);
const counts={tests:count('tests'),passed:count('pass'),failed:count('fail'),skipped:count('skipped'),cancelled:count('cancelled')};
const after=await filesUnder(repository,['skills','tests','scripts','.codex-plugin','.claude-plugin']);
const inputsUnchanged=JSON.stringify(inputs)===JSON.stringify(after);
const passed=exitCode===0&&counts.tests>0&&counts.passed===counts.tests&&counts.failed===0&&counts.skipped===0&&counts.cancelled===0&&inputsUnchanged;
const receipt={schema_version:1,started_at:started,completed_at:new Date().toISOString(),plugin,runtime,counts,exit_code:exitCode,
  passed,inputs_unchanged:inputsUnchanged,source_files:inputs,log_sha256:sha256(Buffer.from(text)),
  evidence_scope:{real_office:true,real_browser:true,provider:'synthetic responses only',user_approval:false,formal_release:false}};
await fs.writeFile(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify({passed,counts,inputs_unchanged:inputsUnchanged,receipt:path.join(output,'receipt.json')}));
process.exitCode=passed?0:1;
