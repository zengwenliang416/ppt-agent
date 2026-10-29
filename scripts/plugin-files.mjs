import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const repository=fileURLToPath(new URL('../',import.meta.url));
export const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
export const roots=['.codex-plugin','.claude-plugin','.agents/plugins','skills','agents','commands',
  'README.md','AGENTS.md','CLAUDE.md','CHANGELOG.md','docs/development-progress.md'];
const excluded=new Set(['__pycache__','node_modules','.DS_Store','.env','auth.json','credentials.json']);
export async function filesUnder(root,entries) {
  const result=[];
  async function visit(relative) {
    const file=path.join(root,relative),stat=await fs.lstat(file);
    if(stat.isSymbolicLink())throw new Error('package-symlink-forbidden:'+relative);
    const name=path.basename(relative);
    if(excluded.has(name)||/\.(pyc|pyo|pem|key)$/.test(name))return;
    if(stat.isDirectory()){for(const child of (await fs.readdir(file)).sort())await visit(path.join(relative,child));}
    else if(stat.isFile())result.push({path:relative.split(path.sep).join('/'),sha256:sha256(await fs.readFile(file)),size:stat.size});
    else throw new Error('package-regular-file-required:'+relative);
  }
  for(const entry of entries)await visit(entry);
  return result.sort((a,b)=>a.path.localeCompare(b.path));
}
export async function validatePlugin(root=repository) {
  const read=async file=>JSON.parse(await fs.readFile(path.join(root,file),'utf8'));
  const codex=await read('.codex-plugin/plugin.json'),host=await read('.claude-plugin/plugin.json'),market=await read('.claude-plugin/marketplace.json');
  if(codex.name!=='ppt-agent'||host.name!==codex.name||host.version!==codex.version||!/^2\.\d+\.\d+-rc\.\d+$/.test(codex.version))throw new Error('plugin-identity-or-version-mismatch');
  if(codex.skills!=='./skills/'||market.plugins?.[0]?.name!==codex.name)throw new Error('plugin-entrypoint-mismatch');
  const skills=[];
  for(const entry of await fs.readdir(path.join(root,'skills'),{withFileTypes:true}))if(entry.isDirectory()){
    const file=path.join(root,'skills',entry.name,'SKILL.md');
    try{const source=await fs.readFile(file,'utf8');const name=source.match(/^name:\s*(.+)$/m)?.[1];if(!name)throw new Error('skill-name-required:'+entry.name);skills.push({directory:entry.name,name});}
    catch(e){if(e.code!=='ENOENT')throw e;}
  }
  for(const name of ['ppt','ppt-content','ppt-research','ppt-imagegen','ppt-slide','_shared'])if(!skills.some(s=>s.directory===name))throw new Error('required-skill-missing:'+name);
  return {name:codex.name,version:codex.version,skills};
}
