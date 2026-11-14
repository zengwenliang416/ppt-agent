import { assert, record, rejectCredentials, hash } from '../../_shared/scripts/run-files.mjs';
import { presentationTypography } from '../../_shared/scripts/presentation-typography.mjs';

export function validateLayoutSystem(system) {
  rejectCredentials(system);
  assert(record(system) && typeof system.font_family === 'string' && /^[\p{L}\p{N} .-]{1,80}$/u.test(system.font_family), 'invalid-layout-font');
  assert(Object.keys(system).every(k => ['font_family', 'font_sizes', 'colors', 'margin', 'gap', 'typography'].includes(k)), 'unknown-layout-system-field');
  presentationTypography(system);
  assert(record(system.colors) && ['paper', 'ink', 'accent'].every(k => /^#[a-f0-9]{6}$/i.test(system.colors[k])), 'invalid-layout-colors');
  assert(record(system.font_sizes) && ['title', 'body', 'source'].every(k => Number.isInteger(system.font_sizes[k]) && system.font_sizes[k] >= 16 && system.font_sizes[k] <= 64), 'invalid-layout-font-sizes');
  assert(Number.isInteger(system.margin) && system.margin >= 32 && system.margin <= 80 &&
    Number.isInteger(system.gap) && system.gap >= 8 && system.gap <= 32, 'invalid-layout-spacing');
}

export function validateStyleSystem(style, system) {
  validateLayoutSystem(system);
  if (style?.mode === 'selected') assert(hash(style.system) === hash(system), 'layout-system-differs-from-style-lock');
}
