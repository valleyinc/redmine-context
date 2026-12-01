/**
 * Datas no formato do idioma para o bundle Markdown (#274); o JSON segue em ISO.
 *
 * Data com hora (`created_on`, ISO com fuso) é convertida para o fuso pedido; sem fuso, vale o
 * do sistema (o mesmo de `Intl.DateTimeFormat().resolvedOptions().timeZone`). Data pura
 * (`start_date`, `YYYY-MM-DD`) não tem fuso: é lida e escrita em UTC, então nunca muda de dia.
 * Data e hora saem de formatadores separados, unidos por um espaço: junto, o pt-BR põe vírgula
 * entre as duas. Alguns ICU usam espaço especial (U+202F, U+00A0); ele vira espaço comum, para a
 * saída não variar com a versão do Node.
 */

/** Formatadores de um bundle: montados uma vez por idioma e fuso, lidos a cada data. */
export interface DateFormats {
  readonly date: Intl.DateTimeFormat; // dia/mês/ano no fuso pedido
  readonly time: Intl.DateTimeFormat; // hora:minuto 24h no fuso pedido
  readonly pureDate: Intl.DateTimeFormat; // dia/mês/ano em UTC, para YYYY-MM-DD
}

const PURE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SPECIAL_SPACES = /[\u00a0\u202f]/g;

/**
 * Monta os formatadores de data de um idioma e fuso.
 *
 * @param timeZone - Fuso IANA (ex.: `America/Sao_Paulo`); ausente = o do sistema.
 * @param locale - Idioma do formato; default pt-BR, como o catálogo de `t()`.
 * @throws {RangeError} Fuso desconhecido pelo ICU.
 */
export function dateFormats(timeZone?: string, locale = 'pt-BR'): DateFormats {
  return {
    date: new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }),
    time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }),
    pureDate: new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }),
  };
}

/**
 * Data com hora no formato do idioma, no fuso dos formatadores.
 *
 * @example formatDateTime(dateFormats('UTC'), '2026-11-30T14:05:00Z') // '30/11/2026 14:05'
 * @returns O texto formatado; valor que não é data sai como veio, sem derrubar o bundle.
 */
export function formatDateTime(formats: DateFormats, iso: string): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) {
    return iso;
  }
  return `${formats.date.format(instant)} ${formats.time.format(instant)}`.replace(SPECIAL_SPACES, ' ');
}

/**
 * Data pura (`YYYY-MM-DD`) no formato do idioma, sem conversão de fuso.
 *
 * @example formatPureDate(dateFormats('Asia/Tokyo'), '2026-11-30') // '30/11/2026'
 * @returns O texto formatado, ou `undefined` se o valor não for uma data `YYYY-MM-DD` válida.
 */
export function formatPureDate(formats: DateFormats, value: string): string | undefined {
  if (!PURE_DATE.test(value)) {
    return undefined;
  }
  const day = new Date(`${value}T00:00:00Z`);
  // O Date aceita 2026-02-30 e devolve 02/03; a volta ao ISO pega esse dia inexistente.
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) {
    return undefined;
  }
  return formats.pureDate.format(day).replace(SPECIAL_SPACES, ' ');
}
