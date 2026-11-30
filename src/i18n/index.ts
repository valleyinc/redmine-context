import { ptBR, type MessageKey } from './pt-BR.js';

export type { MessageKey } from './pt-BR.js';

/** Catálogos por locale. Só pt-BR por ora; en/es entram aqui (ADR-006, decisão 9). */
const catalogs: Record<string, Partial<Record<MessageKey, string>>> = { 'pt-BR': ptBR };

/**
 * Rótulo da chave no locale pedido; locale sem catálogo, ou chave ausente nele, cai em pt-BR.
 *
 * @example t('section.description') // 'Descrição'
 */
export function t(key: MessageKey, locale = 'pt-BR'): string {
  return catalogs[locale]?.[key] ?? ptBR[key];
}
