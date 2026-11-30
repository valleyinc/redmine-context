import { describe, expect, it } from 'vitest';

import { t } from '../../src/i18n/index.js';
import { ptBR } from '../../src/i18n/pt-BR.js';
import { t as tFromPackage } from '../../src/index.js';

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

  it('cobre todas as chaves do catálogo', () => {
    for (const key in ptBR) {
      expect(t(key as keyof typeof ptBR)).toBe(ptBR[key as keyof typeof ptBR]);
    }
  });

  it('chave inexistente é erro de tipo', () => {
    // @ts-expect-error chave fora do catálogo
    expect(t('section.inexistente')).toBeUndefined();
  });

  it('é exportado pela entrada pública do pacote', () => {
    expect(tFromPackage).toBe(t);
  });
});
