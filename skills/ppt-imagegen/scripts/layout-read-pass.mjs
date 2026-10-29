import { AsyncLocalStorage } from 'node:async_hooks';

const passes = new AsyncLocalStorage();

// A fresh pass is bounded by one read phase under the Run writer, never a network request.
export const withLayoutReadPass = callback => passes.run(new Map(), callback);

export async function reuseFullPlanRead(key, read) {
  const pass = passes.getStore();
  if (!pass) return read();
  if (!pass.has(key)) pass.set(key, read());
  return pass.get(key);
}
