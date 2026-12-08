import { describe, expect, it } from 'vitest';

import type { Issue } from '../../../src/index.js';
import { terminalIssue, terminalView } from '../../../src/surfaces/tui/terminal-view.js';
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
  custom_fields: [{ id: 4, name: 'description', value: 'longo\ntexto', raw_value: 'longo\ntexto' }],
  journals: [
    {
      id: 1,
      created_on: '2024-01-03T10:00:00Z',
      user: { id: 1, name: 'Ana' },
      notes: `Nota ${HOSTILE_FILENAME}\rsegunda`,
      details: [
        { property: 'attr', name: 'subject', old_value: `a\n${HOSTILE_FILENAME}`, new_value: 'b' },
        { property: 'attr', name: 'description', old_value: 'a\nb', new_value: 'c' },
      ],
    },
  ],
  attachments: [{ id: 3, filename: HOSTILE_FILENAME, filesize: 10, content_type: 'application/pdf', description: 'anexo\nde duas linhas', created_on: '2024-01-01T10:00:00Z', content_url: 'https://redmine.example/attachments/download/3/ab.pdf' }],
  relations: [],
  children: [],
};

describe('terminalView: cópia com todo texto do Redmine numa linha segura para o terminal (#389)', () => {
  it('texto passa pelo terminalLine, em qualquer profundidade', () => {
    const view = terminalView(ISSUE);
    expect(view.subject).toBe('Assunto ab.pdf');
    expect(view.project.name).toBe('Projetoab.pdf');
    expect(view.status.name).toBe('Nova');
    expect(view.author.name).toBe('Ana xlink');
    expect(view.assigned_to?.name).toBe('Bruno');
    expect(view.attachments[0]?.filename).toBe('ab.pdf');
    expect(view.journals[0]?.details[0]?.old_value).toBe('a ab.pdf');
  });

  it('nenhuma chave vira multilinha pelo nome: CF, detail e anexo chamados description ficam numa linha', () => {
    const view = terminalView(ISSUE);
    expect(view.custom_fields[0]?.value).toBe('longo texto');
    expect(view.journals[0]?.details[1]?.old_value).toBe('a b');
    expect(view.attachments[0]?.description).toBe('anexo de duas linhas');
    expect(view.description).toBe('Linha 1 xlink Linha 3');
  });

  it('não toca no original: o export reusa a issue crua (CLI e MCP byte a byte)', () => {
    const before = JSON.stringify(ISSUE);
    terminalView(ISSUE);
    terminalIssue(ISSUE);
    expect(JSON.stringify(ISSUE)).toBe(before);
  });

  it('números, ausentes e Map (lookups do histórico) passam, com os nomes limpos', () => {
    const lookups = { status: new Map([[1, `Nova${HOSTILE_FILENAME}`]]), user: undefined };
    const view = terminalView(lookups);
    expect(view.status.get(1)).toBe('Novaab.pdf');
    expect(view.user).toBeUndefined();
    expect(terminalView(ISSUE).id).toBe(9);
  });

  it('chaves de Map e de objeto ficam cruas: são só de consulta, nunca exibidas (#395)', () => {
    const key = `k${HOSTILE_FILENAME}`;
    const view = terminalView({ map: new Map([[key, `v${HOSTILE_FILENAME}`]]), record: { [key]: 1 } });
    expect(view.map.get(key)).toBe('vab.pdf'); // a consulta pela chave crua continua achando o valor
    expect(view.record[key]).toBe(1);
  });

  it('fora do contrato lança em vez de virar {} em silêncio: Set, Date, instância de classe, função e ciclo', () => {
    class Ref {
      name = 'x';
    }
    const cycle: Record<string, unknown> = { name: 'a' };
    cycle.self = cycle;
    expect(() => terminalView({ tags: new Set(['a']) })).toThrow(TypeError);
    expect(() => terminalView({ at: new Date(0) })).toThrow(TypeError);
    expect(() => terminalView({ ref: new Ref() })).toThrow(TypeError);
    expect(() => terminalView({ fn: () => 'a' })).toThrow(TypeError);
    expect(() => terminalView(cycle)).toThrow(TypeError);
  });

  it('o mesmo objeto em dois ramos não é ciclo', () => {
    const shared = { name: `Ana${HOSTILE_FILENAME}` };
    expect(terminalView({ author: shared, user: shared })).toEqual({ author: { name: 'Anaab.pdf' }, user: { name: 'Anaab.pdf' } });
  });
});

describe('terminalIssue: issue para a tela, com descrição e notas multilinha pelo caminho (#389)', () => {
  it('issue.description e journal.notes limpam linha a linha e mantêm as quebras como \\n', () => {
    const view = terminalIssue(ISSUE);
    expect(view.description).toBe('Linha 1 xlink\n\nLinha 3');
    expect(view.journals[0]?.notes).toBe('Nota ab.pdf\nsegunda');
  });

  it('o resto segue numa linha, inclusive o que se chama description fora desses caminhos', () => {
    const view = terminalIssue(ISSUE);
    expect(view.subject).toBe('Assunto ab.pdf');
    expect(view.custom_fields[0]?.value).toBe('longo texto');
    expect(view.journals[0]?.details[1]?.old_value).toBe('a b');
    expect(view.attachments[0]?.description).toBe('anexo de duas linhas');
  });

  it('sem descrição nem notas, continuam ausentes', () => {
    const bare = { ...ISSUE, journals: [{ id: 2, created_on: 'x', details: [] }] };
    delete bare.description; // exactOptionalPropertyTypes: ausente, não undefined
    const view = terminalIssue(bare);
    expect(view.description).toBeUndefined();
    expect(view.journals[0]?.notes).toBeUndefined();
  });
});
