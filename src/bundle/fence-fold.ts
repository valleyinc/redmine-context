/**
 * Visões dobradas da neutralização da fence (ADR-006, decisão 2; usadas pelo `fence.ts`).
 *
 * A dobra tira de um texto o que um leitor não vê ou confunde (marcas, formato, controle,
 * sósias, hífens, NFKD) e guarda, por caractere da visão, a posição de origem no texto
 * original, para a troca cair no lugar certo. A decodificação de entidades é à parte e
 * roda sobre a visão: o terminal não decodifica, o navegador decodifica um nível (#358).
 */

/** Entidades nomeadas decodificadas: delimitadores e as invisíveis, de espaço ou de hífen. */
const NAMED = {
  lt: '<', gt: '>', sol: '/', bsol: '\\', nvlt: '<', nvgt: '>', // nvlt/nvgt trazem U+20D2, que a dobra descartaria
  shy: '\u00AD', zerowidthspace: '\u200B', zwj: '\u200D', zwnj: '\u200C', nobreak: '\u2060', // invisíveis: o caractere real, que cada leitura trata
  tab: '\t', newline: '\n', nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', hyphen: '-', dash: '-', minus: '-',
} as const;
/** Entidade nomeada ou numérica; `;` opcional, como os navegadores aceitam. Linear: uma varredura por `&`. */
const ENTITY = new RegExp(`&(?:(${Object.keys(NAMED).join('|')})|#(x[0-9a-f]+|\\d+));?`, 'iy');
export const HAS_ESC_OR_C1 = /[\u001B\u009B]/; // introdutor de sequência de terminal; a CSI inteira não é conferida
export const ESC_OR_C1 = /[\u001B\u009B]/g;
const PRINTABLE_RUN = /[ -~]*/y; // trecho de ASCII imprimível: passa pela dobra como está
export const TAG_NAME = /untrusted-content/i; // fonte única do nome: sem ele na visão decodificada, a FENCE_TAG não casa
/** Unidade só de controle invisível: na leitura crua vira espaço, porque o tokenizer do LLM separa nela. */
const INVISIBLE = /^(?:[\p{Cf}\p{Default_Ignorable_Code_Point}]|(?![\t\n\r])\p{Cc})+$/u;
/** O que some na dobra: marcas (pós-NFKD), formato, controle (exceto \t\n\r) e ignoráveis. */
const DROP = /[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]|(?![\t\n\r])\p{Cc}/gu;
const HYPHEN = /\p{Pd}/gu;
/** Trecho de 2+ caracteres que nem a FENCE_TAG nem uma entidade leem: na dobra, vale um caractere (#406). */
const IRRELEVANT_RUN = /[^<>/\\&#;\w-]{2,}/gu;
/** Sósias das letras do nome, da barra, de traços e do espaço. PARCIAL: o resto é risco aceito (ADR-006). */
const LOOKALIKES = new Map<string, string>();
for (const [ascii, lookalikes] of Object.entries({
  e: '\u0435\u0415\u0395\u04BD\uA4F0\u1D07', // cirílico, grego, Lisu, versalete
  o: '\u043E\u041E\u03BF\u039F\u0585\u2C9F\uA4F3\u1D0F', // cirílico, grego, armênio, copta, Lisu, versalete
  c: '\u0441\u0421\u03F2\u03F9\uA4DA\u1D04',
  s: '\u0455\u0405\uA731\uA4E2',
  u: '\u03C5\u057D\uA4F4\u1D1C',
  n: '\u0578\u039D\uA4E0\u0274',
  t: '\u0422\u03A4\uA4D4\u1D1B\u0167',
  r: '\u0433\uA4E3\u0280',
  d: '\u0501\uA4D3\u1D05',
  '-': '\u2212\u2043\u2796\u203E\u2500\u30FC\u4E00', // menos, traços que não são Pd, katakana U+30FC, ideograma U+4E00
  '/': '\u2044\u2215\u29F8\u2571\u27CB',
  ' ': '\u2800', // braille em branco
})) {
  for (const c of lookalikes) LOOKALIKES.set(c, ascii);
}

/** Unidade que começa em `at`: o texto que ela ocupa no original e o que ela "diz". */
export interface Unit {
  value: string;
  length: number;
}

/** Visão de um texto e, POR CARACTERE dela, a posição de origem no original (`text.length === origin.length`). */
export interface View {
  text: string;
  origin: Int32Array;
}

/** Entidade em `at`, ou null. Fora do Unicode, fica crua. */
export function entityAt(text: string, at: number): Unit | null {
  ENTITY.lastIndex = at;
  const m = ENTITY.exec(text);
  if (!m) return null;
  const [raw, named, numeric] = m;
  if (named) return { value: NAMED[named.toLowerCase() as keyof typeof NAMED], length: raw.length };
  const cp = Number(`0${numeric}`); // "0x3c" e "060" — Number lê os dois
  if (cp > 0x10ffff) return { value: raw, length: raw.length };
  return { value: String.fromCodePoint(cp), length: raw.length };
}

/** Code point em `at` (par de surrogates vale um). */
export function codePointAt(text: string, at: number): Unit {
  const pair = (text.charCodeAt(at) & 0xfc00) === 0xd800 && (text.charCodeAt(at + 1) & 0xfc00) === 0xdc00;
  const length = pair ? 2 : 1;
  return { value: text.slice(at, at + length), length };
}

/** Troca cada sósia pelo ASCII que ele imita. */
function unmask(value: string): string {
  let out = '';
  for (const c of value) out += LOOKALIKES.get(c) ?? c;
  return out;
}

/** Um trecho irrelevante vale o seu primeiro caractere visível, ou um espaço se só tem espaço. */
function firstOf(run: string): string {
  const visible = run.trim();
  return visible === '' ? ' ' : String.fromCodePoint(visible.codePointAt(0) ?? 0x20);
}

/**
 * Dobra de uma unidade: sósias → NFKD → sem DROP → hífens → sósias de novo (a NFKD desmonta U+203E em
 * espaço + marca). Cada {@link IRRELEVANT_RUN} da expansão vira um caractere: a tag não o lê por dentro,
 * e a visão não cresce com a NFKD (U+FDFA vira 18; U+3316, キロメ-トル, vira キ-ト) (#406).
 */
export function foldUnit(value: string, raw: boolean): string {
  if (raw && INVISIBLE.test(value)) return ' ';
  const folded = unmask(unmask(value).normalize('NFKD').replace(DROP, '').replace(HYPHEN, '-'));
  return folded.length <= 2 ? folded : folded.replace(IRRELEVANT_RUN, firstOf); // até 2, não vale cortar
}

/** Copia para `origin`, a partir de `length`, a origem dos caracteres [from, to) de um texto: `at` deles, ou a posição. */
function copyOrigin(origin: Int32Array, length: number, at: Int32Array | null, from: number, to: number): void {
  for (let k = from; k < to; k++) {
    origin[length + k - from] = at === null ? k : (at[k] ?? k);
  }
}

/** `origin` com espaço para `needed` posições: dobra quando falta (a NFKD expande algumas unidades). */
function withRoom(origin: Int32Array, needed: number): Int32Array {
  if (needed <= origin.length) {
    return origin;
  }
  const grown = new Int32Array(Math.max(needed, origin.length * 2));
  grown.set(origin);
  return grown;
}

/**
 * Visão dobrada de `text` na leitura `csi` (null = crua, controle invisível vira espaço), com a
 * origem de cada caractere: `at[i]` quando `text` já vem decodificado, senão `i`. Trechos de ASCII
 * imprimível passam direto; o resto é memoizado por chamada. Não decodifica: a entidade fica como
 * texto, como o terminal a mostra; quem decodifica é o {@link decode}, sobre a visão.
 */
export function fold(text: string, csi: RegExp | null, at: Int32Array | null): View {
  const parts: string[] = [];
  let origin: Int32Array = new Int32Array(text.length);
  let length = 0;
  const memo = new Map<number, string>(); // code point → dobra
  for (let i = 0; i < text.length; ) {
    PRINTABLE_RUN.lastIndex = i;
    PRINTABLE_RUN.test(text);
    const end = PRINTABLE_RUN.lastIndex;
    if (end > i) {
      parts.push(text.slice(i, end));
      origin = withRoom(origin, length + end - i);
      copyOrigin(origin, length, at, i, end);
      length += end - i;
      i = end;
      continue;
    }
    const code = text.charCodeAt(i);
    if (csi !== null && (code === 0x1b || code === 0x9b)) {
      csi.lastIndex = i;
      const sequence = csi.exec(text);
      if (sequence) { // a leitura some com a sequência de terminal
        i += sequence[0].length;
        continue;
      }
    }
    const cp = text.codePointAt(i) ?? 0; // par de surrogates vale um; o solto fica como está
    let folded = memo.get(cp);
    if (folded === undefined) {
      folded = foldUnit(String.fromCodePoint(cp), csi === null);
      memo.set(cp, folded);
    }
    parts.push(folded);
    origin = withRoom(origin, length + folded.length);
    for (let k = 0; k < folded.length; k++) {
      origin[length++] = at === null ? i : (at[i] ?? i);
    }
    i += cp > 0xffff ? 2 : 1;
  }
  return { text: parts.join(''), origin: origin.subarray(0, length) };
}

/**
 * Decodifica UM nível de entidades; o valor herda a origem do `&`. Na visão dobrada (`foldValues`:
 * o valor é dobrado; a entidade de invisível some ou, com `invisibleAsSpace`, vira espaço, e quem
 * chama lê as duas: `untru&shy;sted` só casa sem ela, `content&shy;x` só com o espaço), `&l` + ZWSP +
 * `t;` e `&lt` + `ESC[` + `;` já são `&lt;`. No
 * texto cru (o valor fica cru), `&#x3e;` vira parâmetro da CSI que a leitura seguinte lê (#358).
 * Devolve null, sem montar a origem, quando não há o que ler: o decodificado sem o nome da tag (na
 * visão dobrada, onde a FENCE_TAG roda) ou sem ESC/C1 (no texto cru, para as leituras de terminal).
 * Linear: o corpo de uma entidade não tem `&`, nenhuma leitura se sobrepõe.
 */
export function decode(text: string, at: Int32Array | null, foldValues: boolean, invisibleAsSpace: boolean): View | null {
  const parts: string[] = [];
  const entities: Array<{ amp: number; end: number; valueLength: number }> = [];
  const memo = new Map<string, string>();
  let from = 0;
  for (let i = text.indexOf('&'); i !== -1; i = text.indexOf('&', i + 1)) {
    const entity = entityAt(text, i);
    if (entity === null) {
      continue;
    }
    let value = foldValues ? memo.get(entity.value) : entity.value;
    if (value === undefined) {
      value = foldUnit(entity.value, invisibleAsSpace);
      memo.set(entity.value, value);
    }
    parts.push(text.slice(from, i), value);
    from = i + entity.length;
    entities.push({ amp: i, end: from, valueLength: value.length });
  }
  parts.push(text.slice(from));
  const decoded = parts.join('');
  if (!(foldValues ? TAG_NAME : HAS_ESC_OR_C1).test(decoded)) {
    return null;
  }
  const origin = new Int32Array(decoded.length);
  let length = 0;
  from = 0;
  for (const { amp, end, valueLength } of entities) {
    copyOrigin(origin, length, at, from, amp);
    length += amp - from;
    for (let k = 0; k < valueLength; k++) {
      origin[length++] = at === null ? amp : (at[amp] ?? amp);
    }
    from = end;
  }
  copyOrigin(origin, length, at, from, text.length);
  return { text: decoded, origin };
}
