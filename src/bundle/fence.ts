/**
 * Neutralização de fuga da fence `<untrusted-content>` (ADR-006, decisão 2).
 *
 * A detecção roda numa visão dobrada do texto, unidade a unidade (code point,
 * entidade HTML ou sequência ANSI); a troca acontece no texto ORIGINAL e só nos
 * delimitadores da tag casada: `<` vira `‹` (U+2039) e `>` vira `›` (U+203A).
 * A normalização serve só para detectar: aplicada à saída, mudaria texto
 * legítimo (m², ﬁ, katakana de meia largura) e divergiria do bundle JSON.
 */

/** Entidades nomeadas decodificadas: delimitadores e as invisíveis, de espaço ou de hífen. */
const NAMED = {
  lt: '<', gt: '>', sol: '/', nvlt: '<', nvgt: '>', // nvlt/nvgt trazem U+20D2, que a dobra descartaria
  shy: '', zerowidthspace: '', zwj: '', zwnj: '', nobreak: '', // invisíveis
  tab: '\t', nbsp: ' ', hyphen: '-', dash: '-', minus: '-',
} as const;
/** Entidade nomeada ou numérica; `;` opcional, como os navegadores aceitam. Linear: uma varredura por `&`. */
const ENTITY = new RegExp(`&(?:(${Object.keys(NAMED).join('|')})|#(x[0-9a-f]+|\\d+));?`, 'iy');
/** Sequência CSI do terminal (`ESC [ ... m` e afins): invisível num terminal. */
const CSI = /(?:\u001B\[|\u009B)[0-?]*[ -/]*[@-~]/y;
/** O que some na dobra: marcas (pós-NFKD), formato, controle (exceto \t\n\r) e ignoráveis. */
const DROP = /[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]|(?![\t\n\r])\p{Cc}/gu;
const HYPHEN = /[\p{Pd}−]/gu;
/** Sósias das letras de "untrusted-content", da barra e do espaço (cirílico, grego, armênio). */
const LOOKALIKES = new Map<string, string>([
  ...[...'еЕΕ'].map((c) => [c, 'e'] as const),
  ...[...'оОοΟօ'].map((c) => [c, 'o'] as const),
  ...[...'сСϲϹ'].map((c) => [c, 'c'] as const),
  ...[...'ѕЅ'].map((c) => [c, 's'] as const),
  ...[...'υս'].map((c) => [c, 'u'] as const),
  ...[...'ոΝ'].map((c) => [c, 'n'] as const),
  ...[...'ТΤ'].map((c) => [c, 't'] as const),
  ['ԁ', 'd'],
  ...[...'⁄∕⧸'].map((c) => [c, '/'] as const),
  ['⠀', ' '],
]);
/** Só estes produzem `<` na visão dobrada: atalho para o texto comum. */
const MAY_OPEN = /[<&≮﹤＜]/;
/**
 * Regex do D4 sem o `\s*\/?\s*` (quadrático numa sequência de espaços), aceitando
 * barras repetidas e `\` (a forma `<\/` do JSON), `[^<>]` (um `<` interno abre o
 * próximo casamento) e `>` opcional (um prefixo solto engole a tag real seguinte).
 */
const FENCE_TAG = /<\s*(?:[/\\]\s*)*untrusted-content\b[^<>]*>?/gi;

/** Unidade que começa em `at`: o texto que ela ocupa no original e o que ela "diz". */
interface Unit {
  value: string;
  length: number;
}

/** Entidade em `at`, ou null. Fora do Unicode, fica crua. */
function entityAt(text: string, at: number): Unit | null {
  ENTITY.lastIndex = at;
  const m = ENTITY.exec(text);
  if (!m) return null;
  const [raw, named, numeric] = m;
  if (named) return { value: NAMED[named.toLowerCase() as keyof typeof NAMED], length: raw.length };
  const cp = Number(`0${numeric}`); // "0x3c" e "060" — Number lê os dois
  if (cp > 0x10ffff) return { value: raw, length: raw.length };
  return { value: String.fromCodePoint(cp), length: raw.length };
}

/** Sequência CSI em `at`, ou null: some da visão. */
function csiAt(text: string, at: number): Unit | null {
  CSI.lastIndex = at;
  const m = CSI.exec(text);
  return m ? { value: '', length: m[0].length } : null;
}

/** Code point em `at` (par de surrogates vale um). */
function codePointAt(text: string, at: number): Unit {
  const pair = (text.charCodeAt(at) & 0xfc00) === 0xd800 && (text.charCodeAt(at + 1) & 0xfc00) === 0xdc00;
  const length = pair ? 2 : 1;
  return { value: text.slice(at, at + length), length };
}

function unitAt(text: string, at: number): Unit {
  const head = text[at];
  if (head === '&') return entityAt(text, at) ?? codePointAt(text, at);
  if (head === '\u001B' || head === '\u009B') return csiAt(text, at) ?? codePointAt(text, at);
  return codePointAt(text, at);
}

/** Dobra de uma unidade: NFKD → sem DROP → hífens e sósias para ASCII. */
function foldUnit(value: string): string {
  let out = '';
  for (const c of value.normalize('NFKD').replace(DROP, '').replace(HYPHEN, '-')) out += LOOKALIKES.get(c) ?? c;
  return out;
}

/**
 * Visão dobrada do texto e, POR CARACTERE da visão, o início da unidade de
 * origem (`view.length === origin.length`). ASCII imprimível passa direto; o
 * resto é memoizado por chamada (o Map morre com ela).
 */
function fold(text: string): { view: string; origin: number[] } {
  let view = '';
  const origin: number[] = [];
  const memo = new Map<string, string>();
  for (let i = 0; i < text.length; ) {
    const code = text.charCodeAt(i);
    if (code >= 0x20 && code < 0x7f && code !== 0x26) {
      view += text[i];
      origin.push(i++);
      continue;
    }
    const unit = unitAt(text, i);
    let folded = memo.get(unit.value);
    if (folded === undefined) memo.set(unit.value, (folded = foldUnit(unit.value)));
    view += folded;
    for (let k = 0; k < folded.length; k++) origin.push(i);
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
  const glyphAt = new Map<number, string>(); // posição na visão → glifo
  for (const m of view.matchAll(FENCE_TAG)) {
    glyphAt.set(m.index, '‹');
    if (m[0].endsWith('>')) glyphAt.set(m.index + m[0].length - 1, '›');
  }
  if (glyphAt.size === 0) return text;
  let out = '';
  let cursor = 0;
  for (const [pos, at] of origin.entries()) {
    const glyph = glyphAt.get(pos);
    if (glyph === undefined || at < cursor) continue; // at < cursor: unidade já trocada
    out += text.slice(cursor, at) + glyph;
    cursor = at + unitAt(text, at).length;
  }
  return out + text.slice(cursor);
}
