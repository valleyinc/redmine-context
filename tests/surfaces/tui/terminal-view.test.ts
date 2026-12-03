import { describe, expect, it } from 'vitest';

import type { Issue } from '../../../src/index.js';
import { terminalView } from '../../../src/surfaces/tui/terminal-view.js';
import { HOSTILE_FILENAME } from '../../fixtures/hostile-server-text.js';

const OSC_8 = 'x\u001b]8;;https://evil.example\u001b\\link\u001b]8;;\u001b\\';

const ISSUE: Issue = {
  id: 9,
  subject: `Assunto ${HOSTILE_FILENAME}`,
  description: `Linha 1 ${OSC_8}\r\n\r\nLinha\t3`,
  project: { id: 1, name: `Projeto${HOSTILE_FILENAME}` },
  tracker: { id: 1, name: 'Bug' },
  status: { id: 1, name: 'Nova\u001b[2K' },
  priority: { id: 1, name: 'Alta' },
  author: { id: 1, name: `Ana ${OSC_8}` },
  assigned_to: { id: 2, name: 'Bruno\u0007' },
  created_on: '2024-01-01T10:00:00Z',
  updated_on: '2024-01-02T10:00:00Z',
  custom_fields: [],
  journals: [
    {
      id: 1,
      created_on: '2024-01-03T10:00:00Z',
      user: { id: 1, name: 'Ana' },
      notes: `Nota ${HOSTILE_FILENAME}\rsegunda`,
      details: [{ property: 'attr', name: 'subject', old_value: `a\n${HOSTILE_FILENAME}`, new_value: 'b' }],
    },
  ],
  attachments: [{ id: 3, filename: HOSTILE_FILENAME, filesize: 10, content_type: 'application/pdf', created_on: '2024-01-01T10:00:00Z', content_url: 'https://redmine.example/attachments/download/3/ab.pdf' }],
  relations: [],
  children: [],
};

describe('terminalView: cópia da issue com o texto do Redmine limpo para o terminal (#389)', () => {
  it('texto de uma linha passa pelo terminalLine, em qualquer profundidade', () => {
    const view = terminalView(ISSUE);
    expect(view.subject).toBe('Assunto ab.pdf');
    expect(view.project.name).toBe('Projetoab.pdf');
    expect(view.status.name).toBe('Nova');
    expect(view.author.name).toBe('Ana xlink');
    expect(view.assigned_to?.name).toBe('Bruno');
    expect(view.attachments[0]?.filename).toBe('ab.pdf');
    expect(view.journals[0]?.details[0]?.old_value).toBe('a ab.pdf');
  });

  it('descrição e notas limpam linha a linha e mantêm as quebras como \\n', () => {
    const view = terminalView(ISSUE);
    expect(view.description).toBe('Linha 1 xlink\n\nLinha 3');
    expect(view.journals[0]?.notes).toBe('Nota ab.pdf\nsegunda');
  });

  it('não toca na issue original: o export reusa a issue crua (CLI e MCP byte a byte)', () => {
    const before = JSON.stringify(ISSUE);
    terminalView(ISSUE);
    expect(JSON.stringify(ISSUE)).toBe(before);
  });

  it('números, ausentes e Map (lookups do histórico) passam, com os nomes limpos', () => {
    const lookups = { status: new Map([[1, `Nova${HOSTILE_FILENAME}`]]), user: undefined };
    const view = terminalView(lookups);
    expect(view.status.get(1)).toBe('Novaab.pdf');
    expect(view.user).toBeUndefined();
    expect(terminalView(ISSUE).id).toBe(9);
  });
});
