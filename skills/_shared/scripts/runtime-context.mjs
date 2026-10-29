import { AsyncLocalStorage } from 'node:async_hooks';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const context = new AsyncLocalStorage();
export const withRuntime = (options, operation) => context.run(options, operation);

// Legacy validators without an options argument must inherit the current request,
// not depend on the shell that happened to launch the workbench.
export function runtimeNodeModules() {
  const explicit = context.getStore()?.node_modules ?? process.env.PPT_AGENT_NODE_MODULES;
  if (explicit) return explicit;
  const bundled = path.join(os.homedir(), '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules');
  try { return fs.realpathSync(bundled); }
  catch (error) { if (error.code === 'ENOENT') return undefined; throw error; }
}
