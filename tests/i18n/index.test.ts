import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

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
    expect(t('section.history', undefined, 'pt-BR')).toBe('Histórico');
  });

  it('locale sem catálogo cai em pt-BR', () => {
    expect(t('empty.none', undefined, 'en')).toBe('(nenhum)');
    expect(t('empty.none', undefined, '')).toBe('(nenhum)');
  });

  // Os três rótulos que eram montados em volta do t() saem do catálogo, byte-idênticos (#275).
  it('interpola as variáveis do template', () => {
    expect(t('attachment.size', { size: 340 })).toBe('340 bytes');
    expect(t('relation.delay', { days: 3 })).toBe('atraso: 3d');
    expect(t('bundle.packedBy', { version: '1.0.0' })).toBe('Empacotado por redmine-context v1.0.0.');
  });

  // A palavra e o #id (ou o tipo) vêm juntos do catálogo: a ordem é do idioma, não do código (#266).
  it('referências do histórico são templates completos', () => {
    expect(t('bundle.issueRef', { id: 42 })).toBe('issue #42');
    expect(t('detail.customField', { id: 19 })).toBe('campo #19');
    expect(t('detail.attachment', { id: 12 })).toBe('Anexo #12');
    expect(t('detail.attachmentName', { name: 'a.log' })).toBe('Anexo a.log');
    expect(t('detail.relation', { type: 'blocks' })).toBe('Relação (blocks)');
  });

  it('variável ausente fica literal no texto', () => {
    expect(t('relation.delay')).toBe('atraso: {days}d');
  });

  it('valor interpolado não é interpolado de novo', () => {
    expect(t('bundle.packedBy', { version: '{version}' })).toBe('Empacotado por redmine-context v{version}.');
  });

  it('escolhe singular ou plural pela contagem, nas regras do idioma', () => {
    expect(t('empty.omittedCustomFields', { count: 1 })).toBe('1 campo vazio omitido');
    expect(t('empty.omittedCustomFields', { count: 2 })).toBe('2 campos vazios omitidos');
    expect(t('empty.omittedCustomFields', { count: 12 })).toBe('12 campos vazios omitidos');
  });

  // CLDR do pt: o 0 cai em one. O render nunca chama com 0; o teste fixa a regra para quem chamar.
  it('em pt-BR, 0 usa a forma one', () => {
    expect(t('empty.omittedCustomFields', { count: 0 })).toBe('0 campo vazio omitido');
  });

  // Locale sem catálogo: o texto vem do pt-BR, então o plural segue as regras do pt (no en, 0 seria other).
  it('plural de chave que caiu em pt-BR usa as regras do pt, não as do locale pedido', () => {
    expect(t('empty.omittedCustomFields', { count: 0 }, 'en')).toBe('0 campo vazio omitido');
    expect(t('empty.omittedCustomFields', { count: 2 }, 'en')).toBe('2 campos vazios omitidos');
  });

  it('propriedade herdada não interpola: só a própria do objeto', () => {
    const inherited = Object.create({ name: 'X' }) as Record<string, string>;
    expect(t('detail.attachmentName', inherited)).toBe('Anexo {name}');
  });

  it('plural sem contagem cai na forma other', () => {
    expect(t('empty.omittedCustomFields')).toBe('{count} campos vazios omitidos');
  });

  it('nenhuma chave do catálogo tem rótulo vazio', () => {
    for (const key in ptBR) {
      expect(t(key as MessageKey).trim()).not.toBe('');
    }
  });

  // Chave órfã é rótulo morto: toda chave do catálogo aparece como literal em src/, fora de src/i18n/ (#265).
  it('toda chave do catálogo é usada em src/', () => {
    let source = '';
    for (const file of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
      if (!file.startsWith(`i18n${sep}`) && /\.tsx?$/.test(file)) {
        source += readFileSync(join('src', file), 'utf8');
      }
    }
    const orphans: string[] = [];
    for (const key in ptBR) {
      if (!source.includes(`'${key}'`)) {
        orphans.push(key);
      }
    }
    expect(orphans).toEqual([]);
  });

  it('chave inexistente é erro de tipo', () => {
    // @ts-expect-error chave fora do catálogo é erro de compilação (ADR-006, decisão 9)
    void t('section.inexistente');
  });

  // Interno até a assinatura estabilizar (o locale ainda muda com en/es): exportar
  // congelaria `t` e os nomes das chaves como contrato semver do pacote (#264).
  it('não é exportado pela entrada pública do pacote', () => {
    expect(pkg).not.toHaveProperty('t');
  });
});
