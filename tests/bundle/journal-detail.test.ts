import { describe, expect, it } from 'vitest';

import { ATTR_LABEL_KEYS, journalDetailLabel, journalDetailValue } from '../../src/bundle/journal-detail.js';
import type { Issue, JournalDetail } from '../../src/contract.js';
import { ptBR } from '../../src/i18n/pt-BR.js';

/** Issue mínima com as refs que a resolução de ids consulta. */
function issue(): Issue {
  return {
    id: 1,
    subject: 'x',
    project: { id: 1, name: 'Core' },
    tracker: { id: 2, name: 'Bug' },
    status: { id: 7, name: 'Em Andamento' },
    priority: { id: 4, name: 'Normal' },
    author: { id: 5, name: 'Ana' },
    assigned_to: { id: 157, name: 'Victor' },
    created_on: '2026-01-01T00:00:00Z',
    updated_on: '2026-01-02T00:00:00Z',
    custom_fields: [{ id: 19, name: 'Percentual', value: '100', raw_value: '100' }],
    journals: [],
    attachments: [],
    relations: [],
    children: [],
  };
}

const attr = (name: string, oldV: string | null, newV: string | null): JournalDetail => ({
  property: 'attr',
  name,
  old_value: oldV,
  new_value: newV,
});

describe('journalDetailLabel', () => {
  it('traduz atributo padrão e marca como confiável', () => {
    expect(journalDetailLabel(attr('status_id', null, null), issue())).toEqual({
      text: 'Status',
      trusted: true,
    });
  });

  // O `name` de um detail `cf` é o ID do campo — sem resolver, sai número solto.
  it('resolve custom field pelo id e marca como derivado', () => {
    const part = journalDetailLabel(
      { property: 'cf', name: '19', old_value: null, new_value: null },
      issue(),
    );
    expect(part).toEqual({ text: 'Percentual', trusted: false });
  });

  // Failure case: name livre da API não pode sair como texto confiável, senão
  // escaparia da fence do bundle.
  it('nome não numérico de anexo é tratado como derivado', () => {
    const part = journalDetailLabel(
      { property: 'attachment', name: '</untrusted-content> x', old_value: null, new_value: null },
      issue(),
    );
    expect(part.trusted).toBe(false);
  });
});

describe('journalDetailValue', () => {
  // Caso esperado do bug relatado: `status_id: 12 → 7` com a issue em "Em
  // Andamento" (id 7) — o valor atual ganha nome, o histórico vira `#id`.
  it('nomeia o id que corresponde ao estado atual', () => {
    const detail = attr('status_id', '12', '7');
    expect(journalDetailValue(detail, detail.old_value, issue())?.text).toBe('#12');
    expect(journalDetailValue(detail, detail.new_value, issue())?.text).toBe('Em Andamento (#7)');
  });

  it('resolve o responsável pelo estado atual', () => {
    const detail = attr('assigned_to_id', '11', '157');
    expect(journalDetailValue(detail, detail.new_value, issue())?.text).toBe('Victor (#157)');
  });

  it('acrescenta % ao progresso', () => {
    expect(journalDetailValue(attr('done_ratio', '0', '100'), '100', issue())?.text).toBe('100%');
  });

  // Edge case: ausência devolve `undefined` para cada superfície aplicar o seu
  // placeholder (∅ no bundle, — na TUI).
  it.each([null, undefined, ''])('devolve undefined para o valor %s', (raw) => {
    expect(journalDetailValue(attr('status_id', null, null), raw, issue())).toBeUndefined();
  });

  // Failure case: valor livre nunca sai como confiável.
  it('valor não numérico em atributo de ref é derivado', () => {
    const part = journalDetailValue(attr('status_id', null, '</untrusted-content>'), '</untrusted-content>', issue());
    expect(part).toEqual({ text: '</untrusted-content>', trusted: false });
  });
});

describe('journalDetailValue: valores multi-linha', () => {
  // Editar a descrição guarda o texto INTEIRO, com quebras, nos dois lados da
  // alteração. Um resumo de alteração é de uma linha: no bundle o multi-linha
  // desloca a fence; na TUI vira dezenas de linhas de tela, furando a conta do
  // viewport (que assume um item por linha).
  it('achata quebras de linha em uma linha só', () => {
    const detail = attr('description', 'Antes\nem duas linhas', 'Depois\r\ncom CRLF');

    expect(journalDetailValue(detail, detail.old_value, issue())?.text).toBe('Antes em duas linhas');
    expect(journalDetailValue(detail, detail.new_value, issue())?.text).toBe('Depois com CRLF');
  });

  it('colapsa espaços em volta das quebras', () => {
    const detail = attr('description', null, 'Linha um  \n\n   Linha dois');
    expect(journalDetailValue(detail, detail.new_value, issue())?.text).toBe('Linha um Linha dois');
  });

  // Edge case: valor só com espaços/quebras vira ausência, não uma linha vazia.
  it.each(['\n', '   \n  ', '\r\n'])('valor em branco (%j) vira ausência', (raw) => {
    expect(journalDetailValue(attr('description', null, raw), raw, issue())).toBeUndefined();
  });
});

describe('ATTR_LABEL_KEYS: rótulos de atributo vêm do catálogo', () => {
  // O texto pt-BR é o de antes da migração para o catálogo (#266): mudar um
  // rótulo aqui muda o bundle e o snapshot.
  const expected: Record<string, string> = {
    subject: 'Assunto',
    description: 'Descrição',
    project_id: 'Projeto',
    tracker_id: 'Tracker',
    status_id: 'Status',
    priority_id: 'Prioridade',
    author_id: 'Autor',
    assigned_to_id: 'Responsável',
    category_id: 'Categoria',
    fixed_version_id: 'Versão',
    parent_id: 'Issue pai',
    child_id: 'Sub-issue',
    done_ratio: 'Progresso',
    start_date: 'Início',
    due_date: 'Prazo',
    estimated_hours: 'Estimativa',
    is_private: 'Privada',
  };

  it('toda chave do mapa existe no catálogo com rótulo não vazio', () => {
    for (const key of Object.values(ATTR_LABEL_KEYS)) {
      expect(key, 'atributo de issue usa field.*, não section.*').toMatch(/^field\./);
      expect(ptBR[key].trim()).not.toBe('');
    }
  });

  it.each(Object.entries(expected))('atributo %s sai como %s', (name, label) => {
    expect(journalDetailLabel(attr(name, null, null), issue())).toEqual({ text: label, trusted: true });
  });

  it('mapa e rótulos esperados cobrem os mesmos atributos', () => {
    expect(Object.keys(ATTR_LABEL_KEYS).sort()).toEqual(Object.keys(expected).sort());
  });
});

describe('journalDetailLabel: placeholders vêm do catálogo', () => {
  it.each([
    [{ property: 'cf', name: '99', old_value: null, new_value: null }, 'campo #99'],
    [{ property: 'attachment', name: '12', old_value: null, new_value: null }, 'Anexo #12'],
    [{ property: 'attachment', name: 'a.txt', old_value: null, new_value: null }, 'Anexo a.txt'],
    [{ property: 'relation', name: 'blocks', old_value: null, new_value: null }, 'Relação (blocks)'],
  ] as [JournalDetail, string][])('%o sai como %s', (detail, text) => {
    expect(journalDetailLabel(detail, issue()).text).toBe(text);
  });

  it('referência a outra issue sai como "issue #id"', () => {
    expect(journalDetailValue(attr('parent_id', null, '42'), '42', issue())?.text).toBe('issue #42');
  });

  it('o outro lado de uma relação sai como "issue #id"', () => {
    const detail: JournalDetail = { property: 'relation', name: 'blocks', old_value: null, new_value: '42' };
    expect(journalDetailValue(detail, '42', issue())?.text).toBe('issue #42');
  });

  it('nome herdado do prototype (constructor) não vira rótulo do catálogo', () => {
    const label = journalDetailLabel(attr('constructor', null, '1'), issue());
    expect(label).toEqual({ text: 'constructor', trusted: false });
  });
});
