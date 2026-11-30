/**
 * Neutralização de fuga da fence `<untrusted-content>` (ADR-006, decisão 2).
 *
 * Um valor do Redmine pode trazer algo que um LLM ou um renderizador lê como
 * abertura ou fechamento da fence: atributos, espaços internos, sinais de largura
 * cheia, entidades HTML, caracteres de largura zero, formas que só casam após
 * NFKC. A detecção roda numa VISÃO DOBRADA do texto, unidade a unidade (um code
 * point ou uma entidade): entidade decodificada uma vez → NFKC → ignoráveis
 * (`Default_Ignorable_Code_Point`) removidos. Cada caractere dobrado guarda a
 * unidade de origem, então a troca acontece no texto ORIGINAL.
 *
 * O NFKC serve só para detectar; nunca é aplicado à saída. Ele muda texto
 * legítimo (m² → m2, ﬁ → fi, ½ → 1⁄2, katakana de meia largura, NBSP → espaço)
 * e a saída divergiria do bundle JSON, que carrega o valor cru.
 *
 * A troca mexe só nos delimitadores da tag casada: a unidade que vira `<` passa
 * a `‹` (U+2039) e a que vira `>` passa a `›` (U+203A), ambos estáveis no NFKC e
 * fora dos ignoráveis. Sem `<` não existe tag, então a saída não reintroduz uma
 * tag válida, e a função é idempotente.
 */

/** Entidades que podem formar a tag; `;` opcional, como os navegadores aceitam. */
const ENTITY = /&(?:(lt|gt|sol)|#(\d{1,7})|#x([0-9a-f]{1,6}));?/iy;
const NAMED = { lt: '<', gt: '>', sol: '/' };
const IGNORABLE = /\p{Default_Ignorable_Code_Point}/gu;
/** Só estes podem produzir `<` na visão dobrada: atalho para o texto comum. */
const MAY_OPEN = /[<&\uFE64\uFF1C]/;
/**
 * A regex do D4 com duas mudanças: `>` opcional (um prefixo solto engole a tag
 * real seguinte) e `[^<>]` (um `<` interno começa o próximo casamento).
 */
const FENCE_TAG = /<\s*\/?\s*untrusted-content\b[^<>]*>?/gi;

/** Unidade que começa em `at`: entidade decodificada ou um code point. */
function unitAt(text: string, at: number): { value: string; length: number } {
  ENTITY.lastIndex = at;
  const m = text[at] === '&' ? ENTITY.exec(text) : null;
  const [raw = '', named, dec, hex] = m ?? [];
  if (named) return { value: NAMED[named.toLowerCase() as keyof typeof NAMED], length: raw.length };
  const cp = m ? Number(dec ?? `0x${hex}`) : Infinity;
  if (cp <= 0x10ffff) return { value: String.fromCodePoint(cp), length: raw.length };
  const length = text.codePointAt(at)! > 0xffff ? 2 : 1;
  return { value: text.slice(at, at + length), length };
}

/** Visão dobrada do texto e, para cada caractere dela, o início da unidade de origem. */
function fold(text: string): { view: string; origin: number[] } {
  let view = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; ) {
    const unit = unitAt(text, i);
    const folded = unit.value.normalize('NFKC').replace(IGNORABLE, '');
    for (let k = 0; k < folded.length; k++) origin.push(i);
    view += folded;
    i += unit.length;
  }
  return { view, origin };
}

/**
 * Neutraliza tentativas de abrir ou fechar a fence dentro do conteúdo.
 *
 * @param text - Conteúdo bruto derivado do Redmine.
 * @returns O mesmo texto, com os delimitadores de cada tag trocados por `‹`/`›`.
 */
export function neutralizeFence(text: string): string {
  if (!MAY_OPEN.test(text)) return text;
  const { view, origin } = fold(text);
  const swaps: Array<[number, string]> = []; // [início da unidade no original, glifo]
  for (const m of view.matchAll(FENCE_TAG)) {
    swaps.push([origin[m.index]!, '‹']);
    if (m[0].endsWith('>')) swaps.push([origin[m.index + m[0].length - 1]!, '›']);
  }
  let out = '';
  let cursor = 0;
  for (const [at, glyph] of swaps) {
    out += text.slice(cursor, at) + glyph;
    cursor = at + unitAt(text, at).length;
  }
  return out + text.slice(cursor);
}
