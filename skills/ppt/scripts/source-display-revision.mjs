import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { assert, hash, optionalJson, readText, writeText } from '../../_shared/scripts/run-files.mjs';

// These are generation-owned paths, never upstream research, style or materials.
export const sourceDisplayDownstreamPaths = Object.freeze([
  'imagegen/layout', 'imagegen/final', 'editable-ppt', 'delivery', 'output',
  'layout-lock.json', 'final-image-lock.json', 'editable-ppt-lock.json', 'delivery-lock.json',
  'workbench/execution-authorizations.json', 'workbench/execution-approvals',
]);
export const isSourceDisplayRevision = request => request.kind === 'narrative' && request.operation?.type === 'set-source-display';
const deliveryTemporaryPath = /^\.output-(?:staging|rollback)-[a-zA-Z0-9_-]+$/;
async function deliveryTemporaryPaths(root) {
  return (await fs.readdir(root)).filter(name => deliveryTemporaryPath.test(name)).sort();
}

async function checkedPath(root, relative, createParents = false) {
  const parts = relative.split('/');
  assert(parts.every(p => p && p !== '.' && p !== '..' && !p.includes('\\')) && !path.isAbsolute(relative), 'unsafe-downstream-history-path');
  let current = root;
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part);
    if (createParents) await fs.mkdir(current).catch(e => { if (e.code !== 'EEXIST') throw e; });
    const stat = await fs.lstat(current);
    assert(stat.isDirectory() && !stat.isSymbolicLink(), 'unsafe-downstream-history-path');
  }
  return path.join(current, parts.at(-1));
}

async function snapshotPath(root, relative) {
  const entries = [], providerStates = [];
  async function visit(file, suffix) {
    const stat = await fs.lstat(file);
    assert(!stat.isSymbolicLink() && (stat.isFile() || stat.isDirectory()), 'unsafe-downstream-artifact');
    if (stat.isDirectory()) {
      entries.push({ path: suffix, type: 'directory' });
      for (const child of (await fs.readdir(file)).sort()) await visit(path.join(file, child), suffix ? suffix + '/' + child : child);
      return;
    }
    const handle = await fs.open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      assert((await handle.stat()).isFile(), 'unsafe-downstream-artifact');
      const digest = crypto.createHash('sha256');
      let bytes = 0;
      for await (const chunk of handle.createReadStream({ autoClose: false })) { digest.update(chunk); bytes += chunk.length; }
      entries.push({ path: suffix, type: 'file', bytes, sha256: digest.digest('hex') });
    } finally { await handle.close(); }
    if (path.basename(file) === 'state.json' && /(?:visual-jobs|\/jobs)\//.test(file)) {
      const state = await optionalJson(root, relative + (suffix ? '/' + suffix : ''));
      providerStates.push({ path: relative + (suffix ? '/' + suffix : ''), status: state?.status ?? 'unknown',
        job_hash: state?.job_hash ?? null, outcome_unknown: state?.status !== 'succeeded', automatic_retry: false });
    }
  }
  try { await visit(await checkedPath(root, relative), ''); }
  catch (error) { if (error.code === 'ENOENT' && entries.length === 0) return null; throw error; }
  return { entries, tree_hash: hash(entries), provider_states: providerStates };
}

export async function previewSourceDisplayDownstream(root) {
  const paths = [];
  for (const source of [...sourceDisplayDownstreamPaths, ...await deliveryTemporaryPaths(root)]) paths.push({ source, snapshot: await snapshotPath(root, source) });
  const transfer = { schema_version: 1, paths, automatic_retry: false };
  return { ...transfer, transfer_hash: hash(transfer), history_path: 'narrative/downstream-history/<revision_hash>/' };
}

function validateTransfer(transfer) {
  const names = transfer?.paths?.map(item => item.source);
  assert(transfer?.schema_version === 1 && transfer.automatic_retry === false &&
    Array.isArray(names) && hash(names.slice(0, sourceDisplayDownstreamPaths.length)) === hash(sourceDisplayDownstreamPaths) &&
    names.slice(sourceDisplayDownstreamPaths.length).every(name => deliveryTemporaryPath.test(name)) &&
    new Set(names).size === names.length &&
    transfer.transfer_hash === hash({ schema_version: 1, paths: transfer.paths, automatic_retry: false }), 'invalid-downstream-transfer');
}

// All paths are checked before any move. Recovery accepts exactly one intact copy
// at either side of each rename; absent-at-preview paths must remain absent.
export async function isolateSourceDisplayDownstream(root, revisionHash, transfer) {
  validateTransfer(transfer);
  assert(/^[a-f0-9]{64}$/.test(revisionHash), 'invalid-downstream-revision-hash');
  const history = 'narrative/downstream-history/' + revisionHash;
  assert((await deliveryTemporaryPaths(root)).every(name => transfer.paths.some(item => item.source === name)), 'downstream-revision-recovery-conflict');
  const moves = [];
  for (const item of transfer.paths) {
    const source = await snapshotPath(root, item.source);
    const destination = await snapshotPath(root, history + '/' + item.source);
    const expected = item.snapshot?.tree_hash;
    assert(item.snapshot ?
      ((source?.tree_hash === expected && destination === null) || (source === null && destination?.tree_hash === expected)) :
      (source === null && destination === null), 'downstream-revision-recovery-conflict');
    if (source) moves.push(item);
  }
  const manifest = { schema_version: 1, revision_hash: revisionHash, transfer_hash: transfer.transfer_hash,
    automatic_retry: false, paths: transfer.paths, history_path: history + '/',
    notice: 'Historical generation only. Approvals and execution authorizations do not apply to the revised deck. Unknown provider outcomes must not be retried automatically.' };
  const index = '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>来源显示修订历史</title><h1>修订前下游历史</h1><p>此处保留旧图、请求、回执和批准；不得复用于修订后的页面。结果不明的 Provider 请求不得自动重发。</p><p>修订：' + revisionHash + '</p><p><a href="manifest.json">完整文件哈希与转移清单</a></p><ul>' + transfer.paths.filter(item => item.snapshot).map(item => '<li><a href="' + item.source + '">' + item.source + '</a></li>').join('') + '</ul></html>';
  const historyFiles = [['manifest.json', JSON.stringify(manifest, null, 2) + '\n'], ['index.html', index]], missing = [];
  for (const [file, content] of historyFiles) {
    let previous;
    try { previous = await readText(root, history + '/' + file); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    assert(previous === undefined || previous === content, 'downstream-history-manifest-conflict');
    if (previous === undefined) missing.push([file, content]);
  }
  for (const [file, content] of missing) await writeText(root, history + '/' + file, content);
  for (const item of moves) {
    const destination = await checkedPath(root, history + '/' + item.source, true);
    // Recheck immediately before rename to avoid replacing intervening evidence.
    assert((await snapshotPath(root, history + '/' + item.source)) === null &&
      (await snapshotPath(root, item.source))?.tree_hash === item.snapshot.tree_hash, 'downstream-revision-recovery-conflict');
    await fs.rename(await checkedPath(root, item.source), destination);
  }
  return { history_path: history + '/', transfer_hash: transfer.transfer_hash };
}
