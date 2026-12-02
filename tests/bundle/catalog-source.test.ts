import { describe, expect, it, vi } from 'vitest';

import { buildMarkdownBundle } from '../../src/bundle/index.js';
import { journalDetailLabel, journalDetailValue } from '../../src/bundle/journal-detail.js';
import type { Issue, JournalDetail } from '../../src/contract.js';
import { t } from '../../src/i18n/index.js';

// Catálogo de teste no lugar do pt-BR: se a saída muda, o texto vem do catálogo, não do código (#266, #275).
vi.mock('../../src/i18n/pt-BR.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../src/i18n/pt-BR.js')>();
  const testCatalog = {
    ...original.ptBR,
    'bundle.issueRef': '[ticket {id}]',
    'detail.customField': '[field {id}]',
    'detail.attachment': '[file {id}]',
    'detail.attachmentName': '[file named {name}]',
    'detail.relation': '[{type} relation]',
    'attachment.size': '[{size} B]',
    'relation.delay': '[delay {days}]',
    'bundle.packedBy': '[packed {version}]',
    'empty.omittedCustomFields': { other: '[{count} omitted]' }, // só other: exercita a forma de reserva
    'bundle.issueTitle': '[title {id}] {constructor}{toString}', // {constructor}: propriedade do prototype, sem variável
    'section.journal': '[note {id}]',
    'attachment.title': '[attachment {id}]',
  };
  return { ...original, ptBR: testCatalog };
});

/** Issue mínima: só o que as referências consultam. */
function issue(): Issue {
  return {
    id: 1,
    subject: 'x',
    project: { id: 1, name: 'Core' },
    tracker: { id: 2, name: 'Bug' },
    status: { id: 7, name: 'Novo' },
    priority: { id: 4, name: 'Normal' },
    author: { id: 5, name: 'Ana' },
    created_on: '2026-01-01T00:00:00Z',
    updated_on: '2026-01-02T00:00:00Z',
    custom_fields: [{ id: 4, name: 'Vazio', value: null, raw_value: null }],
    journals: [],
    attachments: [{ id: 5, filename: 'a.log', filesize: 10, created_on: '2026-01-01T00:00:00Z', content_url: 'u' }],
    relations: [{ id: 3, issue_id: 1, issue_to_id: 9, relation_type: 'blocks', delay: 2 }],
    parent: { id: 8 },
    children: [{ id: 10 }],
  };
}

function detail(property: string, name: string, newValue: string | null = null): JournalDetail {
  return { property, name, old_value: null, new_value: newValue };
}

describe('referências do histórico saem do catálogo', () => {
  it('rótulos de custom field, anexo e relação seguem o template do catálogo', () => {
    expect(journalDetailLabel(detail('cf', '99'), issue()).text).toBe('[field 99]');
    expect(journalDetailLabel(detail('attachment', '12'), issue()).text).toBe('[file 12]');
    expect(journalDetailLabel(detail('attachment', 'a.log'), issue()).text).toBe('[file named a.log]');
    expect(journalDetailLabel(detail('relation', 'blocks'), issue()).text).toBe('[blocks relation]');
  });

  it('referência de issue nos valores do histórico segue o template', () => {
    expect(journalDetailValue(detail('relation', 'blocks'), '9', issue())?.text).toBe('[ticket 9]');
    expect(journalDetailValue(detail('attr', 'parent_id'), '8', issue())?.text).toBe('[ticket 8]');
  });

  it('relações, pai e sub-issues do Markdown seguem o template', () => {
    const md = buildMarkdownBundle(issue(), { baseUrl: 'https://redmine.example', toolVersion: '0.1.0', timeZone: 'UTC' });
    expect(md).toContain('→ [ticket 9] ([delay 2])');
    expect(md).toContain('## Issue Pai\n\n- [ticket 8]');
    expect(md).toContain('- [ticket 10]');
  });

  it('tamanho do anexo, rodapé e omitidos (só com a forma other) seguem o catálogo', () => {
    const md = buildMarkdownBundle(issue(), { baseUrl: 'https://redmine.example', toolVersion: '0.1.0', timeZone: 'UTC' });
    expect(md).toContain('**[attachment 5]** — [10 B]');
    expect(md).toContain('## Custom Fields\n\n_[1 omitted]_');
    expect(md).toContain('---\n\n_[packed 0.1.0]_\n');
  });

  it('títulos da issue, do journal e do anexo seguem o template, com a marcação no código', () => {
    const journal = { id: 7, user: { id: 5, name: 'Ana' }, notes: 'oi', created_on: '2026-01-01T00:00:00Z', details: [] };
    const withJournal = { ...issue(), journals: [journal] };
    const md = buildMarkdownBundle(withJournal, { baseUrl: 'https://redmine.example', toolVersion: '0.1.0', timeZone: 'UTC' });
    expect(md.split('\n')[0]).toBe('# [title 1] {constructor}{toString}');
    expect(md).toContain('### [note 7] — ');
    expect(md).toContain('- **[attachment 5]** — [10 B]');
  });

  it('placeholder com nome de propriedade do prototype fica literal', () => {
    expect(t('bundle.issueTitle', { id: 1 })).toBe('[title 1] {constructor}{toString}');
  });
});
