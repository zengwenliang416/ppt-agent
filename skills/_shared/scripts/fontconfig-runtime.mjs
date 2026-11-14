import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

// The bundled libfontconfig may have a build-machine default config path.
// Select a real config before loading sharp/Pango; an explicit caller config
// remains authoritative and must exist. The explicit fontfile still selects
// the approved face; this config supplies discovery and fallback infrastructure.
export function configureFontconfig() {
  const bundled = fileURLToPath(new URL('../fonts/fonts.conf', import.meta.url));
  const file = process.env.FONTCONFIG_FILE || bundled;
  if (!path.isAbsolute(file)) throw new Error('fontconfig-absolute-config-required');
  let bytes;
  try { bytes = fs.readFileSync(file); }
  catch { throw new Error('fontconfig-config-unavailable'); }
  if (!bytes.toString('utf8').includes('<fontconfig')) throw new Error('fontconfig-invalid-config');
  if (!process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = file;
  return { policy: file === bundled ? 'bundled-system-font-discovery-v1' : 'explicit-fontconfig',
    config_hash: crypto.createHash('sha256').update(bytes).digest('hex') };
}
