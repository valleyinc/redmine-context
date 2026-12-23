/**
 * Memória do texto extraído enorme no bundle Markdown (#369, gap #406).
 *
 * A dobra da fence expande a NFKD de U+33AF (`rad∕s2`) por caractere, e roda UMA vez sobre a seção
 * de anexos inteira: sem teto, 32 MiB hostis chegavam a cerca de 2 GB de pico; com teto só por
 * anexo, 32 anexos de 1 Mi chegavam a 4 GB. O teto da seção corta antes do bloco, então o pico fica
 * no tamanho do teto, não no dos textos nem no número de anexos. A carga é a pior achada na revisão:
 * um gatilho de cada leitura (invisível, ESC, entidade) e o resto de U+33AF, que custa 1 no teto.
 *
 * Arquivo à parte: `maxRSS` é a marca máxima do processo inteiro. Junto de outros testes de MiB,
 * ela já estaria alta e o teste passaria sem medir nada. O pool `forks` do vitest roda cada arquivo
 * num processo novo; com `threads`, o processo é o mesmo, e a guarda do `isMainThread` falha.
 */

import { isMainThread } from 'node:worker_threads';

import { describe, expect, it } from 'vitest';

import { buildMarkdownBundle } from '../../src/bundle/index.js';
import { EXTRACTED_TEXT_MAX } from '../../src/bundle/markdown.js';
import type { ExtractionResult, Issue } from '../../src/contract.js';

const ATTACHMENTS = 32;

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
  attachments: Array.from({ length: ATTACHMENTS }, (_, i) => ({ id: 20 + i, filename: `a${i}.pdf`, filesize: 100, created_on: '2026-07-20T12:00:00Z', content_url: `u${i}` })),
  relations: [],
  children: [],
};

describe('texto extraído enorme: memória do bundle Markdown (#369, gap #406)', () => {
  it('32 anexos hostis, um deles com 32 MiB: o pico de memória fica abaixo de 512 MiB', () => {
    expect(isMainThread).toBe(true); // processo próprio: o maxRSS mede só este arquivo
    const huge = `<\u200B\u001B[&lt;${'㎯'.repeat(32 << 20)}`;
    const mib = `<\u200B\u001B[&lt;${'㎯'.repeat(1 << 20)}`;
    const extractions = new Map<number, ExtractionResult>(ISSUE.attachments.map((att, i) => [att.id, { status: 'done', text: i === 0 ? huge : mib }]));
    const before = process.resourceUsage().maxRSS; // KiB
    const md = buildMarkdownBundle(ISSUE, { baseUrl: 'https://redmine.example', toolVersion: '0.1.0', timeZone: 'UTC', extractions });
    const peak = (process.resourceUsage().maxRSS - before) * 1024;
    expect(md.length).toBeLessThan(EXTRACTED_TEXT_MAX + 64 * 1024);
    expect(peak).toBeLessThan(512 * 1024 * 1024);
  }, 60_000);
});
