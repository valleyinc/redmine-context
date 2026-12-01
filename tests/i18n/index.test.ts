import { describe, expect, it } from 'vitest';

import { t } from '../../src/i18n/index.js';
import { ptBR, type MessageKey } from '../../src/i18n/pt-BR.js';
import * as pkg from '../../src/index.js';

describe('i18n: catálogo pt-BR e t()', () => {
  it('devolve o rótulo pt-BR da chave', () => {
    expect(t('section.description')).toBe('Descrição');
    expect(t('field.assignee')).toBe('Responsável');
  });

  it('aceita locale pt-BR explícito', () => {
    expect(t('section.history', 'pt-BR')).toBe('Histórico');
  });

  it('locale sem catálogo cai em pt-BR', () => {
    expect(t('empty.none', 'en')).toBe('(nenhum)');
    expect(t('empty.none', '')).toBe('(nenhum)');
  });

  it('nenhuma chave do catálogo tem rótulo vazio', () => {
    for (const key in ptBR) {
      expect(t(key as MessageKey).trim()).not.toBe('');
    }
  });

  // Os rótulos do bundle Markdown e da busca (#265) vêm do catálogo: o texto fixa a saída byte a byte.
  it('cobre os rótulos de markdown.ts e search-list.ts', () => {
    const expected: Record<string, string> = {
      'bundle.issueTitle': 'Issue',
      'bundle.issueRef': 'issue',
      'bundle.packedBy': 'Empacotado por',
      'section.customFields': 'Custom Fields',
      'section.journal': 'Journal',
      'section.parent': 'Issue Pai',
      'section.children': 'Sub-issues',
      'section.attachments': 'Anexos',
      'field.createdOn': 'Criada em',
      'field.updatedOn': 'Atualizada em',
      'relation.delay': 'atraso',
      'attachment.title': 'Anexo',
      'attachment.name': 'Nome',
      'attachment.url': 'URL',
      'attachment.description': 'Descrição',
      'attachment.extractedText': 'Texto extraído',
      'attachment.reason': 'Motivo',
      'attachment.artifacts': 'Artefatos',
      'empty.noneFeminine': '(nenhuma)',
      'empty.unknown': '(desconhecido)',
      'empty.noChanges': '(sem alterações ou notas)',
      'empty.noText': '(sem texto)',
      'empty.noResults': '(nenhum resultado)',
      'search.status': 'status',
      'search.assignee': 'responsável',
    };
    for (const key in expected) {
      expect(t(key as MessageKey)).toBe(expected[key]);
    }
  });

  it('chave inexistente é erro de tipo', () => {
    // @ts-expect-error chave fora do catálogo é erro de compilação (ADR-006, decisão 9)
    void t('section.inexistente');
  });

  // Interno até a assinatura estabilizar (interpolação/plural na #275): exportar
  // congelaria `t` e os nomes das chaves como contrato semver do pacote (#264).
  it('não é exportado pela entrada pública do pacote', () => {
    expect(pkg).not.toHaveProperty('t');
  });
});
