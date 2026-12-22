/**
 * `hasModifier` (#402): Ctrl ou Alt anulam o atalho de letra solta; o Esc
 * sozinho, que o Ink 6 também marca com `key.meta`, não.
 */
import { describe, expect, it } from 'vitest';

import { hasModifier } from '../../../src/surfaces/tui/shortcut-key.js';

describe('TUI: hasModifier (#402)', () => {
  it.each([
    ['letra solta', { ctrl: false, meta: false, escape: false }, false],
    ['Ctrl+letra', { ctrl: true, meta: false, escape: false }, true],
    ['Alt+letra (ESC + letra)', { ctrl: false, meta: true, escape: false }, true],
    ['Esc sozinho, que o Ink marca com meta', { ctrl: false, meta: true, escape: true }, false],
  ])('%s', (_name, key, expected) => {
    expect(hasModifier(key)).toBe(expected);
  });
});
