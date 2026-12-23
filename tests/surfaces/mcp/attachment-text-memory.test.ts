/**
 * Memória da `get_attachment_text` com o texto extraído enorme (#421).
 *
 * Sem teto, 32 MiB hostis (o caso da #406) chegavam a 1,5 GiB de pico: a dobra NFKD da fence
 * expande U+33AF (`rad∕s2`) por caractere. O teto corta antes do `fenceBlock`, então o pico fica no
 * tamanho do teto, não no do texto. A carga é a do teste do bundle Markdown: um gatilho de cada
 * leitura (invisível, ESC, entidade) e o resto de U+33AF, que custa 1 no teto.
 *
 * Arquivo à parte pelo motivo de `tests/bundle/extracted-text-memory.test.ts`: o `maxRSS` é a marca
 * máxima do processo inteiro, e só o pool `forks` do vitest dá um processo por arquivo.
 */

import { isMainThread } from 'node:worker_threads';

import { describe, expect, it } from 'vitest';

import { EXTRACTED_TEXT_MAX } from '../../../src/bundle/markdown.js';
import * as core from '../../../src/index.js';
import { createGetAttachmentTextHandler, type McpServerDeps } from '../../../src/surfaces/mcp/server.js';

describe('get_attachment_text: memória com o texto extraído enorme (#421)', () => {
  it('32 MiB hostis: o pico de memória fica abaixo de 512 MiB e a resposta no teto', async () => {
    expect(isMainThread).toBe(true); // processo próprio: o maxRSS mede só este arquivo
    const text = `<\u200B\u001B[&lt;${'㎯'.repeat(32 << 20)}`;
    const deps: McpServerDeps = {
      fetchIssueBundle: core.fetchIssueBundle,
      searchIssues: core.fetchIssueSearch,
      fetchLastIssues: core.fetchLastIssues,
      fetchAttachmentText: () => Promise.resolve({ attachmentId: 77, extraction: { status: 'done', text } }),
      resolveApiKey: () => Promise.resolve('key'),
      env: { REDMINE_URL: 'https://redmine.example' },
      toolVersion: '0.1.0',
      log: () => undefined,
    };
    const before = process.resourceUsage().maxRSS; // KiB
    const result = await createGetAttachmentTextHandler(deps)({ issue_id: 42, attachment_id: 77 });
    const peak = (process.resourceUsage().maxRSS - before) * 1024;
    expect(peak).toBeLessThan(512 * 1024 * 1024);
    const [first] = result.content;
    expect(first?.type === 'text' ? first.text.length : 0).toBeLessThan(EXTRACTED_TEXT_MAX + 64 * 1024);
  }, 60_000);
});
