import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { assert, record, readBytes } from './run-files.mjs';

export const DEFAULT_TYPOGRAPHY = Object.freeze({ schema_version: 1, chinese_family: 'Microsoft YaHei',
  latin_family: 'SimHei', latin_label: '黑体', source: 'presentation-default',
  artistic_titles: 'purposeful-short-titles-only-body-readability-first' });

export function presentationTypography(system = {}) {
  const value = system.typography;
  if (!value) return { ...DEFAULT_TYPOGRAPHY };
  const family = name => typeof name === 'string' && /^[\p{L}\p{N} .-]{1,80}$/u.test(name);
  assert(record(value) && Object.keys(value).every(k => ['chinese_family','latin_family','reason','artistic_title_reason'].includes(k)) &&
    family(value.chinese_family) && family(value.latin_family) && typeof value.reason === 'string' &&
    value.reason.trim() && value.reason.length <= 1000 && (value.artistic_title_reason === undefined ||
      typeof value.artistic_title_reason === 'string' && value.artistic_title_reason.trim() && value.artistic_title_reason.length <= 500), 'invalid-presentation-typography');
  return { ...DEFAULT_TYPOGRAPHY, ...value, latin_label: value.latin_family === 'SimHei' ? '黑体' : value.latin_family,
    source: 'explicit-design-requirement' };
}

export function typographyPrompt(system = {}) {
  const typography = presentationTypography(system);
  return 'Presentation typography requirement: Chinese text uses ' + typography.chinese_family +
    ' (default: 微软雅黑); English/Latin text uses ' + typography.latin_family +
    (familyMatches([typography.latin_family], 'SimHei') ? ' (黑体, not an implicit Arial/Inter substitution). ' :
      ' (explicit exception to the 黑体/SimHei default). ') +
    (typography.reason ? 'Explicit design requirement: ' + typography.reason + '. ' : '') +
    'Use restrained artistic lettering only for short titles with a stated design purpose; body text must stay readable. ' +
    (typography.artistic_title_reason ? 'Title treatment purpose: ' + typography.artistic_title_reason + '. ' : '') +
    'Model-rendered bitmap lettering is a visual approximation, not verified use of an installed font file. Exact editable typefaces are validated separately.';
}

const normalized = family => family.toLowerCase().replace(/[\s_-]/g, '');
export function familyMatches(families, expected) {
  const aliases = [['Microsoft YaHei','微软雅黑'],['SimHei','黑体']];
  const group = aliases.find(names => names.some(name => normalized(name) === normalized(expected))) ?? [expected];
  return families.some(family => group.some(name => normalized(name) === normalized(family)));
}

// Read name records from the actual sfnt/TTC bytes. File names and caller labels
// are not proof that a requested family is present. Never execute font content.
export function fontFamilies(bytes) {
  const within = (offset, length) => { assert(Number.isInteger(offset) && offset >= 0 && offset + length <= bytes.length, 'invalid-font-metadata'); };
  within(0, 12);
  const offsets = bytes.toString('ascii',0,4) === 'ttcf' ? (() => {
    const count = bytes.readUInt32BE(8); assert(count > 0 && count <= 128, 'invalid-font-metadata'); within(12,count*4);
    return Array.from({length:count},(_,i)=>bytes.readUInt32BE(12+i*4));
  })() : [0];
  const result = new Set();
  for (const offset of offsets) {
    within(offset,12); const count = bytes.readUInt16BE(offset+4); within(offset+12,count*16);
    for (let i=0;i<count;i++) {
      const table=offset+12+i*16;
      if(bytes.toString('ascii',table,table+4)!=='name')continue;
      const start=bytes.readUInt32BE(table+8),length=bytes.readUInt32BE(table+12);within(start,length);within(start,6);
      const records=bytes.readUInt16BE(start+2),strings=start+bytes.readUInt16BE(start+4);within(start+6,records*12);
      for(let n=0;n<records;n++) {
        const r=start+6+n*12,platform=bytes.readUInt16BE(r),id=bytes.readUInt16BE(r+6);
        if(![1,16].includes(id))continue;
        const size=bytes.readUInt16BE(r+8),position=strings+bytes.readUInt16BE(r+10);within(position,size);
        let name;
        if(platform===0||platform===3){assert(size%2===0,'invalid-font-metadata');name=Buffer.from(bytes.subarray(position,position+size)).swap16().toString('utf16le');}
        else if(platform===1)name=bytes.toString('latin1',position,position+size);
        if(name?.trim())result.add(name.trim());
      }
    }
  }
  assert(result.size>0,'font-family-metadata-required');return [...result];
}

export async function inspectReferenceFont(file, expected, system = {}) {
  const families=fontFamilies(await readBytes(path.dirname(file),path.basename(file),64*1024*1024));
  assert(familyMatches(families,expected),'reference-font-family-file-mismatch');
  const requested=presentationTypography(system);
  const missing=[['chinese',requested.chinese_family],['latin',requested.latin_family]].filter(([,family])=>!familyMatches(families,family));
  return { role:'layout-reference-only', actual_families:families, selected_family:expected,
    requested, exact_requested_pair:missing.length===0,
    warnings:missing.map(([script,family])=>'reference-font-substitution:'+script+':'+family+':'+expected),
    notice:missing.length?'参考稿使用显式指定的实际字体；它不代表已安装或使用微软雅黑/黑体。正式可编辑对象需要真实字库或记录明确替代理由。':'参考字体文件含所要求字体族；仍须检查具体字符覆盖。' };
}

export async function inspectInstalledTypography({ directories, files = [] } = {}) {
  directories ??= ['/Library/Fonts','/System/Library/Fonts','/System/Library/Fonts/Supplemental',path.join(os.homedir(),'Library/Fonts')];
  const candidates=new Set(files.filter(Boolean)),unreadable=[];
  for(const dir of directories){let entries;try{entries=await fs.readdir(dir,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')continue;throw error;}
    for(const entry of entries)if(entry.isFile()&&/\.(ttf|otf|ttc)$/i.test(entry.name))candidates.add(path.join(dir,entry.name));}
  const available=[];
  for(const file of candidates){try{const families=fontFamilies(await readBytes(path.dirname(file),path.basename(file),64*1024*1024));available.push({file,families});}catch{unreadable.push(file);}}
  const requested=presentationTypography();
  return {requested,fonts:Object.fromEntries(['chinese','latin'].map(script=>{const family=requested[script+'_family'];const matches=available.filter(font=>familyMatches(font.families,family));return [script,{family,status:matches.length?'available':'missing',files:matches.map(font=>font.file)}];})),
    scanned_directories:directories,unreadable, downloaded_fonts:0,
    recovery:'使用已有合法授权字库配置；缺失时在 typography 中明确指定替代字体及 reason，并在对象重建中记录 font_substitutions。不会自动获取或分发商业字库。'};
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))
  inspectInstalledTypography({files:process.argv.slice(2)}).then(value=>process.stdout.write(JSON.stringify(value,null,2)+'\n')).catch(error=>{process.stderr.write(error.message+'\n');process.exitCode=1;});
