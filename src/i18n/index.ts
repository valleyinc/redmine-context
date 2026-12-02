import { ptBR, type MessageKey } from './pt-BR.js';

export type { MessageKey } from './pt-BR.js';

/** Rótulo com plural: uma forma por categoria do `Intl.PluralRules`; `other` é a de reserva. */
type PluralMessage = Partial<Record<Intl.LDMLPluralRule, string>> & { readonly other: string };

/** Catálogos por locale. Só pt-BR por ora; en/es entram aqui (ADR-006, decisão 9). */
const catalogs: Record<string, Partial<Record<MessageKey, string | PluralMessage>>> = { 'pt-BR': ptBR };

/** Regras de plural por locale, montadas no primeiro rótulo com plural do locale. */
const pluralRules: Record<string, Intl.PluralRules> = {};

const PLACEHOLDER = /\{(\w+)\}/g;

/**
 * Rótulo da chave no locale pedido; locale sem catálogo, ou chave ausente nele, cai em pt-BR.
 * `{nome}` no texto recebe `vars.nome` (variável ausente ou herdada fica literal); num rótulo com plural,
 * `vars.count` escolhe a forma pelas regras do idioma do texto.
 *
 * @example t('section.description') // 'Descrição'
 * @example t('empty.omittedCustomFields', { count: 2 }) // '2 campos vazios omitidos'
 */
export function t(key: MessageKey, vars?: Record<string, string | number>, locale = 'pt-BR'): string {
  const localized = catalogs[locale]?.[key];
  const message: string | PluralMessage = localized ?? ptBR[key];
  let text: string;
  if (typeof message === 'object') {
    const rulesLocale = localized === undefined ? 'pt-BR' : locale;
    const rules = pluralRules[rulesLocale] ?? new Intl.PluralRules(rulesLocale);
    pluralRules[rulesLocale] = rules;
    text = message[rules.select(Number(vars?.['count']))] ?? message.other; // sem count: NaN, forma other
  } else {
    text = message;
  }
  if (vars === undefined) {
    return text;
  }
  return text.replace(PLACEHOLDER, (placeholder, name: string) => (Object.hasOwn(vars, name) ? String(vars[name]) : placeholder));
}
