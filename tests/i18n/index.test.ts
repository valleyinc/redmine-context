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
    for (const key of Object.keys(ptBR) as MessageKey[]) {
      expect(t(key).trim()).not.toBe('');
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
