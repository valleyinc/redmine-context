/**
 * Memória do texto extraído enorme no bundle Markdown (#369, gap #406).
 *
 * A dobra da fence expande a NFKD de U+33AF (`rad∕s2`) e U+3316 por caractere: sem teto, 32 MiB
 * hostis chegavam a cerca de 2,3 GB de pico. O teto corta o texto antes do bloco, então o pico
 * fica no tamanho do teto, não no do texto.
 *
 * Arquivo à parte: `maxRSS` é a marca máxima do processo inteiro. Junto de outros testes de MiB,
 * ela já estaria alta e o teste passaria sem medir nada; o vitest roda cada arquivo num processo novo.
 */

import { describe, expect, it } from 'vitest';

import { buildMarkdownBundle } from '../../src/bundle/index.js';
import { EXTRACTED_TEXT_MAX } from '../../src/bundle/markdown.js';
import type { Issue } from '../../src/contract.js';

const ISSUE: Issue = {
  id: 100,
  subject: 'Assunto',
  project: { id: 1, name: 'P' },
  tracker: { id: 1, name: 'T' },
  status: { id: 1, name: 'S' },
  priority: { id: 1, name: 'N' },
  author: { id: 1, name: 'A' },
  created_on: '2026-07-20T09:00:00Z',
  updated_on: '2026-07-20T12:00:00Z',
  custom_fields: [],
  journals: [],
  attachments: [{ id: 20, filename: 'a.pdf', filesize: 100, created_on: '2026-07-20T12:00:00Z', content_url: 'u1' }],
  relations: [],
  children: [],
};

describe('texto extraído enorme: memória do bundle Markdown (#369, gap #406)', () => {
  it('32 MiB de U+33AF/U+3316 hostil: o pico de memória fica abaixo de 512 MiB', () => {
    const text = '㎯㌖<​'.repeat(8 << 20); // 32 Mi unidades UTF-16
    const before = process.resourceUsage().maxRSS; // KiB
    const md = buildMarkdownBundle(ISSUE, { baseUrl: 'https://redmine.example', toolVersion: '0.1.0', timeZone: 'UTC', extractions: new Map([[20, { status: 'done', text }]]) });
    const peak = (process.resourceUsage().maxRSS - before) * 1024;
    expect(md.length).toBeLessThan(EXTRACTED_TEXT_MAX + 64 * 1024);
    expect(peak).toBeLessThan(512 * 1024 * 1024);
  }, 60_000);
});
