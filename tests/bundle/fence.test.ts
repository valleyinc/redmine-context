/**
 * Fuga da fence `<untrusted-content>` (M7-02, ADR-006 decisão 2).
 *
 * A matriz vem de `tests/fixtures/fence-escape-matrix.ts` e roda contra as duas
 * formas da fence: inline (payload colado às tags reais, pega o prefixo sem `>`
 * que engole o fechamento) e bloco (payload no meio de texto comum).
 */
import { describe, expect, it } from 'vitest';

import { neutralizeFence } from '../../src/bundle/fence.js';
import { fenceBlock, fenceInline } from '../../src/bundle/markdown.js';
import { countFenceTags, FENCE_ESCAPE_MATRIX, LEGIT_TEXTS } from '../fixtures/fence-escape-matrix.js';

describe('matriz de fuga: só as duas tags reais sobrevivem', () => {
  it.each(FENCE_ESCAPE_MATRIX)('inline: $name', ({ payload }) => {
    expect(countFenceTags(fenceInline(payload))).toBe(2);
  });

  it.each(FENCE_ESCAPE_MATRIX)('bloco: $name', ({ payload }) => {
    const out = fenceBlock(`antes ${payload} depois`);
    expect(countFenceTags(out)).toBe(2);
    expect(out.startsWith('<untrusted-content>\n')).toBe(true); // o nome da tag não muda
    expect(out.endsWith('\n</untrusted-content>')).toBe(true);
  });
});

describe('conteúdo legítimo atravessa a fence byte a byte', () => {
  it.each(LEGIT_TEXTS)('%s', (text) => {
    expect(fenceInline(text)).toBe(`<untrusted-content>${text}</untrusted-content>`);
  });
});

describe('neutralizeFence: troca só os delimitadores da tag', () => {
  it.each([
    ['</untrusted-content x="1">', '‹/untrusted-content x="1"›'],
    ['&lt;/untrusted-content&gt;', '‹/untrusted-content›'],
    ['＜／untrusted-content＞', '‹／untrusted-content›'],
    ['a <\u200B/untrusted-content> b', 'a ‹\u200B/untrusted-content› b'],
    ['fim </untrusted-content', 'fim ‹/untrusted-content'],
    ['<untrusted-content a<b>', '‹untrusted-content a<b>'],
  ])('%j', (input, expected) => {
    expect(neutralizeFence(input)).toBe(expected);
  });

  it('entidade numérica fora do Unicode não é decodificada', () => {
    expect(neutralizeFence('&#99999999;/untrusted-content>')).toBe('&#99999999;/untrusted-content>');
  });

  it.each(FENCE_ESCAPE_MATRIX)('idempotente: $name', ({ payload }) => {
    const once = neutralizeFence(payload);
    expect(neutralizeFence(once)).toBe(once);
    expect(countFenceTags(once)).toBe(0);
  });
});
