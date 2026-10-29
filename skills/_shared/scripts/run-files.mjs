import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const assert = (value, code) => { if (!value) throw new Error(code); };
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const stable = value => Array.isArray(value) ? value.map(stable) : record(value) ?
  Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
export const hash = value => crypto.createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
export function failureCode(error) {
  if (typeof error?.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)) return error.code;
  if (error instanceof SyntaxError) return 'invalid-json';
  return typeof error?.message === 'string' && /^[a-z0-9_.:-]+$/.test(error.message) ? error.message : 'invalid-artifact';
}
export function rejectCredentials(value) {
  const serialized = JSON.stringify(value);
  assert(!/(?:sk-[A-Za-z0-9_-]{12,}|Bearer\s+\S+|(?:api[_-]?key|password|secret|access[_-]?token)\s*[:=]\s*\S+)/i.test(serialized), 'credential-shaped-artifact');
  if (Array.isArray(value)) value.forEach(rejectCredentials);
  else if (record(value)) for (const [key, child] of Object.entries(value)) {
    assert(!/^(?:api[_-]?key|authorization|password|secret|access[_-]?token)$/i.test(key), 'credential-field-forbidden');
    if (record(child) || Array.isArray(child)) rejectCredentials(child);
  }
}

export async function runDirectory(workspace, id) {
  assert(typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(id), 'invalid-run-id');
  let root = await fs.realpath(workspace);
  for (const part of ['openspec', 'changes', id]) {
    root = path.join(root, part);
    const info = await fs.lstat(root);
    assert(info.isDirectory() && !info.isSymbolicLink(), 'unsafe-run-directory');
  }
  return root;
}

async function localPath(root, relative, createParents = false) {
  assert(typeof relative === 'string' && relative.length > 0 && !path.isAbsolute(relative), 'invalid-artifact-path');
  const parts = relative.split('/');
  assert(parts.every(p => p && p !== '.' && p !== '..' && !p.includes('\\')), 'invalid-artifact-path');
  let dir = root;
  for (const p of parts.slice(0, -1)) {
    dir = path.join(dir, p);
    if (createParents) await fs.mkdir(dir).catch(e => { if (e.code !== 'EEXIST') throw e; });
    const info = await fs.lstat(dir);
    assert(info.isDirectory() && !info.isSymbolicLink(), 'unsafe-artifact-directory');
  }
  return path.join(dir, parts.at(-1));
}

export async function readText(root, relative) {
  return (await readBytes(root, relative, 2 * 1024 * 1024)).toString('utf8');
}

export async function readBytes(root, relative, maxBytes = 16 * 1024 * 1024) {
  const target = await localPath(root, relative);
  const handle = await fs.open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const info = await handle.stat();
    assert(info.isFile() && info.size <= maxBytes, 'unsafe-or-oversized-artifact');
    return await handle.readFile();
  } finally { await handle.close(); }
}
export async function readJson(root, relative) { return JSON.parse(await readText(root, relative)); }
export async function optionalJson(root, relative) {
  try { return await readJson(root, relative); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}

export async function writeText(root, relative, value) {
  assert(typeof value === 'string' && Buffer.byteLength(value) <= 2 * 1024 * 1024, 'oversized-artifact');
  return writeBytes(root, relative, Buffer.from(value));
}

export async function writeBytes(root, relative, value, maxBytes = 16 * 1024 * 1024) {
  assert(Number.isInteger(maxBytes)&&maxBytes>0&&maxBytes<=64*1024*1024&&Buffer.isBuffer(value) && value.length <= maxBytes, 'oversized-artifact');
  const target = await localPath(root, relative, true);
  const temporary = target + '.' + crypto.randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, value, { flag: 'wx', mode: 0o600 });
    await fs.rename(temporary, target);
  } finally { await fs.unlink(temporary).catch(e => { if (e.code !== 'ENOENT') throw e; }); }
}
export const writeJson = (root, relative, value) => writeText(root, relative, JSON.stringify(value, null, 2) + '\n');
export async function withWriter(root, operation) {
  const marker = path.join(root, '.research-write-lock');
  try { await fs.mkdir(marker, { mode: 0o700 }); }
  catch (error) { if (error.code === 'EEXIST') throw new Error('research-writer-active'); throw error; }
  try { return await operation(); }
  finally { await fs.rmdir(marker); }
}
