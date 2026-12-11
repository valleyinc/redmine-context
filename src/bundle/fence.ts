/**
 * Neutralização de fuga da fence `<untrusted-content>` (ADR-006, decisão 2).
 *
 * A detecção roda em visões dobradas do texto, uma por leitura (o terminal some com a
 * sequência inteira ou só com o introdutor; a crua não some com nada). Cada visão vale
 * como está, porque o terminal não decodifica entidades, e decodificada num nível,
 * como o navegador (#358). Cada caractere da visão guarda a posição de origem; a troca
 * acontece no texto ORIGINAL e só nos delimitadores da tag casada: `<` vira U+2039 e
 * `>` vira U+203A (aspas angulares simples). A normalização serve só para detectar:
 * aplicada à saída, mudaria texto legítimo (m², ﬁ, katakana de meia largura) e
 * divergiria do bundle JSON.
 */

/** Entidades nomeadas decodificadas: delimitadores e as invisíveis, de espaço ou de hífen. */
const NAMED = {
  lt: '<', gt: '>', sol: '/', bsol: '\\', nvlt: '<', nvgt: '>', // nvlt/nvgt trazem U+20D2, que a dobra descartaria
  shy: '\u00AD', zerowidthspace: '\u200B', zwj: '\u200D', zwnj: '\u200C', nobreak: '\u2060', // invisíveis: o caractere real, que cada leitura trata
  tab: '\t', newline: '\n', nbsp: ' ', ensp: ' ', emsp: ' ', thinsp: ' ', hyphen: '-', dash: '-', minus: '-',
} as const;
/** Entidade nomeada ou numérica; `;` opcional, como os navegadores aceitam. Linear: uma varredura por `&`. */
const ENTITY = new RegExp(`&(?:(${Object.keys(NAMED).join('|')})|#(x[0-9a-f]+|\\d+));?`, 'iy');
/** Leituras: some a CSI inteira (o terminal), só o introdutor, ou nada (crua, null: controle invisível vira espaço). */
const CSI_FULL = /(?:\u001B\[|\u009B)[0-?]*[ -/]*[@-~]/y;
const CSI_INTRO = /\u001B\[|\u009B/y;
const HAS_CSI = /[\u001B\u009B]/;
const PRINTABLE_RUN = /[ -~]*/y; // trecho de ASCII imprimível: passa pela dobra como está
const TAG_NAME = /untrusted-content/i; // sem ele na visão decodificada, a FENCE_TAG não casa
const CSI_ENTITY = /&#(?:x0*(?:1b|9b)|0*(?:27|155))/i; // entidade que PODE ser ESC/C1 (o prefixo basta: é só um atalho)
const CSI_SPANS = new RegExp(CSI_FULL.source, 'g');
const ESC_OR_C1 = new RegExp(HAS_CSI.source, 'g');
/** Unidade só de controle invisível: na leitura crua vira espaço, porque o tokenizer do LLM separa nela. */
const INVISIBLE = /^(?:[\p{Cf}\p{Default_Ignorable_Code_Point}]|(?![\t\n\r])\p{Cc})+$/u;
const HAS_INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]|(?![\t\n\r])\p{Cc}|&/u; // & pode ser entidade de invisível
/** O que some na dobra: marcas (pós-NFKD), formato, controle (exceto \t\n\r) e ignoráveis. */
const DROP = /[\p{M}\p{Cf}\p{Default_Ignorable_Code_Point}]|(?![\t\n\r])\p{Cc}/gu;
const HYPHEN = /\p{Pd}/gu;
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
/** Só estes produzem `<` na visão dobrada: atalho para o texto comum. */
const MAY_OPEN = /[<&\u226E\uFE64\uFF1C\uFF06\uFE60]/; // ＆ e ﹠ viram & na NFKD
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

/** Visão de um texto e, POR CARACTERE dela, a posição de origem no original (`text.length === origin.length`). */
interface View {
  text: string;
  origin: Int32Array;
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

/** Code point em `at` (par de surrogates vale um). */
function codePointAt(text: string, at: number): Unit {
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

/** Dobra de uma unidade: sósias → NFKD → sem DROP → hífens → sósias de novo (a NFKD desmonta U+203E em espaço + marca). */
function foldUnit(value: string, raw: boolean): string {
  if (raw && INVISIBLE.test(value)) return ' ';
  return unmask(unmask(value).normalize('NFKD').replace(DROP, '').replace(HYPHEN, '-'));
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
function fold(text: string, csi: RegExp | null, at: Int32Array | null): View {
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
 * o valor é dobrado como na leitura), `&l` + ZWSP + `t;` e `&lt` + `ESC[` + `;` já são `&lt;`. No
 * texto cru (o valor fica cru), `&#x3e;` vira parâmetro da CSI que a leitura seguinte lê (#358).
 * Devolve null, sem montar a origem, quando não há o que ler: o decodificado sem o nome da tag (na
 * visão dobrada, onde a FENCE_TAG roda) ou sem ESC/C1 (no texto cru, para as leituras de terminal).
 * Linear: o corpo de uma entidade não tem `&`, nenhuma leitura se sobrepõe.
 */
function decode(text: string, at: Int32Array | null, foldValues: boolean): View | null {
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
      value = foldUnit(entity.value, false);
      memo.set(entity.value, value);
    }
    parts.push(text.slice(from, i), value);
    from = i + entity.length;
    entities.push({ amp: i, end: from, valueLength: value.length });
  }
  parts.push(text.slice(from));
  const decoded = parts.join('');
  if (!(foldValues ? TAG_NAME : HAS_CSI).test(decoded)) {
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

/** Anota em `glyphs` (posição no original → glifo) os delimitadores das tags da visão. */
function markDelimiters({ text, origin }: View, glyphs: Map<number, string>): void {
  for (const m of text.matchAll(FENCE_TAG)) {
    glyphs.set(origin[m.index] ?? m.index, '\u2039');
    if (m[0].endsWith('>')) {
      const close = m.index + m[0].length - 1;
      glyphs.set(origin[close] ?? close, '\u203A');
    }
  }
}

/** CSIs (leitura inteira) com uma troca DENTRO: o ESC/C1 deles vira U+241B e o CSI deixa de existir. */
function brokenSequences(text: string, ordered: Array<[number, string]>): Array<[number, string]> {
  const broken = new Set<number>();
  const spans = text.matchAll(CSI_SPANS);
  let span = spans.next();
  for (const [at] of ordered) {
    while (!span.done && span.value.index + span.value[0].length <= at) span = spans.next();
    if (!span.done && span.value.index < at) broken.add(span.value.index);
  }
  return [...broken].map((at) => [at, '\u241B']);
}

/** Anota os delimitadores das leituras de `text`, cada uma como está e decodificada; com `at`, `text` já vem decodificado e não decodifica de novo. */
function markReadings(text: string, at: Int32Array | null, glyphs: Map<number, string>): void {
  for (const csi of [CSI_FULL, CSI_INTRO, null]) {
    if ((csi === CSI_INTRO && !HAS_CSI.test(text)) || (csi === null && !HAS_INVISIBLE.test(text))) continue;
    const view = fold(text, csi, at);
    markDelimiters(view, glyphs); // sem decodificar: o terminal mostra &shy; como texto, e o nome acaba ali
    const decoded = at === null && view.text.includes('&') ? decode(view.text, view.origin, true) : null;
    if (decoded !== null) {
      markDelimiters(decoded, glyphs);
    }
  }
}

/**
 * Uma passada: detecta nas leituras e troca os delimitadores (e o ESC/C1 dos CSIs atingidos).
 * Cada leitura vale como está (o terminal não decodifica) e decodificada DEPOIS de tirar CSIs e
 * invisíveis; se as entidades decodificadas trazem ESC/C1, as leituras rodam também sobre o texto
 * decodificado (#358).
 */
function swapDelimiters(text: string): string {
  const glyphs = new Map<number, string>(); // posição no original → glifo
  markReadings(text, null, glyphs);
  if (text.includes('&') && (HAS_CSI.test(text) || CSI_ENTITY.test(text))) {
    const decoded = decode(text, null, false);
    if (decoded !== null) {
      markReadings(decoded.text, decoded.origin, glyphs);
    }
  }
  if (glyphs.size === 0) return text;
  const ordered = [...glyphs].sort(([a], [b]) => a - b);
  const swaps = [...ordered, ...brokenSequences(text, ordered)].sort(([a], [b]) => a - b);
  let out = '';
  let cursor = 0;
  for (const [at, glyph] of swaps) {
    if (at < cursor) continue; // unidade já trocada
    out += text.slice(cursor, at) + glyph;
    const entity = entityAt(text, at); // a de < ou > some inteira (&lt sem ; também); outra (o &#x3 de &#x3 + ZWSP + c;) troca só o &
    const value = entity === null ? '' : foldUnit(entity.value, false);
    cursor = at + (entity !== null && (value === '<' || value === '>') ? entity.length : codePointAt(text, at).length);
  }
  return out + text.slice(cursor);
}

/**
 * Neutraliza tentativas de abrir ou fechar a fence dentro do conteúdo.
 *
 * Com controles ou sequências de terminal, uma troca pode mudar outra leitura; uma
 * passada confere a saída e, se ainda houver tag, todo ESC/C1 vira U+241B e a
 * troca roda sobre o texto sem sequências (uma leitura só). No máximo três
 * passadas lineares, sem laço até ponto fixo.
 *
 * @param text - Conteúdo bruto derivado do Redmine.
 * @returns O mesmo texto, com os delimitadores de cada tag trocados por U+2039/U+203A.
 */
export function neutralizeFence(text: string): string {
  if (!MAY_OPEN.test(text)) return text;
  const out = swapDelimiters(text);
  if (out === text || !HAS_INVISIBLE.test(text) || swapDelimiters(out) === out) return out;
  return swapDelimiters(text.replace(ESC_OR_C1, '\u241B'));
}

/** Todo fim de linha que CommonMark, Unicode, JS ou o splitlines() do Python reconhecem (FS/GS/RS inclusos). */
const EOL = /\r\n|[\n\r\v\f\u001C-\u001E\u0085\u2028\u2029]/;

/**
 * Achata um valor externo em UMA linha: quebras e os espaços em volta viram um espaço.
 *
 * Dentro de um bloco cada valor ocupa uma linha (ADR-006, decisão 2): um valor
 * multi-linha não forja a linha vizinha. Linear de propósito — a regex anterior
 * (`\s*\n\s*`) era quadrática numa sequência longa de espaços.
 *
 * @param raw - Valor bruto derivado do Redmine.
 * @returns O mesmo texto numa linha, sem espaço nas pontas.
 */
export function flatten(raw: string): string {
  const parts: string[] = [];
  for (const line of raw.split(EOL)) {
    const trimmed = line.trim();
    if (trimmed !== '') parts.push(trimmed);
  }
  return parts.join(' ');
}

/**
 * Entidades HTML que o MD mostra decodificadas (#273); o nome diferencia caixa, como no HTML.
 * Tabela à parte da {@link NAMED}, que guarda o valor DOBRADO e serve só para detectar. Sem as
 * invisíveis (`shy`, `zwj`, `zwnj`, `ZeroWidthSpace`, `NoBreak`): essas ficam cruas.
 */
const HTML_ENTITIES: Record<string, string> = {
  amp: '&', AMP: '&', lt: '<', LT: '<', gt: '>', GT: '>', quot: '"', QUOT: '"', apos: "'",
  nbsp: '\u00A0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009', Tab: '\t', NewLine: ' ', // fim de linha vira espaço
  sol: '/', bsol: '\\', hyphen: '\u2010', dash: '\u2010', minus: '\u2212', ndash: '\u2013', mdash: '\u2014',
  hellip: '\u2026', lsquo: '\u2018', rsquo: '\u2019', sbquo: '\u201A', ldquo: '\u201C', rdquo: '\u201D', bdquo: '\u201E',
  laquo: '\u00AB', raquo: '\u00BB', bull: '\u2022', middot: '\u00B7', deg: '\u00B0', copy: '\u00A9', reg: '\u00AE',
  trade: '\u2122', euro: '\u20AC', cent: '\u00A2', pound: '\u00A3', sect: '\u00A7', para: '\u00B6', ordf: '\u00AA',
  ordm: '\u00BA', times: '\u00D7', divide: '\u00F7', plusmn: '\u00B1', iexcl: '\u00A1', iquest: '\u00BF', micro: '\u00B5',
  sup2: '\u00B2', sup3: '\u00B3', frac12: '\u00BD', frac14: '\u00BC', frac34: '\u00BE',
};
// Acentos do português e do espanhol (&aacute; vira á): letra + acento combinante, composta pela NFC.
for (const [name, mark, letters] of [
  ['acute', '\u0301', 'aeiouyAEIOUY'],
  ['grave', '\u0300', 'aeiouAEIOU'],
  ['circ', '\u0302', 'aeiouAEIOU'],
  ['tilde', '\u0303', 'anoANO'],
  ['uml', '\u0308', 'aeiouyAEIOU'],
  ['cedil', '\u0327', 'cC'],
] as const) {
  for (const letter of letters) {
    HTML_ENTITIES[letter + name] = (letter + mark).normalize('NFC');
  }
}
/** Entidade completa, com `;`, lida em `lastIndex`. Cada `&` lê só as letras ou dígitos que o seguem. */
const HTML_ENTITY = /&(?:#[xX]([0-9a-fA-F]+)|#(\d+)|([A-Za-z][A-Za-z0-9]*));/y;
/** O que a entidade numérica não fabrica: controle, formato (bidi, Tags), ignorável, uso privado, não-caractere. */
const RAW_CODE_POINT = /[\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}\p{Co}\p{Noncharacter_Code_Point}]/u;
/** Partes da saída por janela do {@link decodeEntities}: um `join` por janela, nunca uma parte por entidade no fim. */
const DECODE_WINDOW = 8_192;

/** Caractere de uma entidade numérica, `' '` para fim de linha, ou undefined: fica crua. */
function numericEntity(code: number): string | undefined {
  if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) {
    return undefined;
  }
  const value = String.fromCodePoint(code);
  if (EOL.test(value)) {
    return ' ';
  }
  return value === '\t' || !RAW_CODE_POINT.test(value) ? value : undefined;
}

/**
 * Decodifica UM nível de entidades HTML, como o navegador: `&amp;lt;` vira `&lt;` e para aí.
 *
 * OPT-IN: só o texto do Redmine passa por aqui ({@link redmineLine} e os chamadores do
 * `markdown.ts`); o texto extraído de anexo, a consulta da busca e o texto nosso ficam crus.
 * Esquecer um ponto de chamada é seguro: a entidade sai crua e a detecção dobrada ainda a pega.
 * Fica cru o nome desconhecido, a entidade sem `;` (`AT&T`, `?a=1&copy=2`) e a numérica que não
 * é caractere (surrogate, acima de U+10FFFF) ou que seria controle, bidi ou invisível (`&#27;`,
 * `&#155;`, `&#8238;`; só `&#9;` passa). A que decodifica para fim de linha (`&#10;`, `&NewLine;`)
 * vira espaço: nenhuma entidade cria linha nova no bloco, e o HTML também a mostra como espaço.
 * Laço de `indexOf('&')` com a saída unida por janela: memória linear, sem uma parte por entidade.
 *
 * @param text - Texto bruto do Redmine.
 * @returns O texto com as entidades conhecidas trocadas pelo caractere.
 */
export function decodeEntities(text: string): string {
  const chunks: string[] = [];
  let parts: string[] = [];
  let cursor = 0;
  for (let at = text.indexOf('&'); at !== -1; at = text.indexOf('&', at + 1)) {
    HTML_ENTITY.lastIndex = at;
    const match = HTML_ENTITY.exec(text);
    if (match === null) {
      continue;
    }
    const [raw, hex, decimal, name] = match;
    let value: string | undefined;
    if (name !== undefined) {
      value = Object.hasOwn(HTML_ENTITIES, name) ? HTML_ENTITIES[name] : undefined;
    } else {
      value = numericEntity(hex === undefined ? Number(decimal) : parseInt(hex, 16));
    }
    if (value === undefined) {
      continue;
    }
    parts.push(text.slice(cursor, at), value);
    cursor = at + raw.length;
    if (parts.length >= DECODE_WINDOW) {
      chunks.push(parts.join(''));
      parts = [];
    }
  }
  if (cursor === 0) {
    return text;
  }
  parts.push(text.slice(cursor));
  chunks.push(parts.join(''));
  return chunks.join('');
}

/** Onde o código pode começar: fence no início da linha (até 3 espaços), sequência de crases, `<pre`/`<code` ou `@`. */
const CODE_START = /^ {0,3}(`{3,}|~{3,})|`+|<(pre|code)(?=[\s>])|@/gim;
/** Linha que pode fechar uma fence: até 3 espaços, crases ou tis, e só espaço depois. */
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/gm;
/** Fechamento de cada tag de código; `\s*` só depois do nome literal, então linear. */
const HTML_CODE_CLOSE = { pre: /<\/pre\s*>/gi, code: /<\/code\s*>/gi } as const;
const BACKTICKS = /`+/g;
/** Primeira crase ou fim de linha: a busca para na linha da fence. */
const BACKTICK_OR_EOL = /[`\n\r]/g;
const SPACE = /\s/;
const ALNUM = /[\p{L}\p{N}]/u;

/** Fim da fence `fence` (a sequência de abertura): depois da linha que a fecha, ou o fim do texto. */
function fenceEnd(text: string, from: number, fence: string): number {
  FENCE_CLOSE.lastIndex = from;
  for (let close = FENCE_CLOSE.exec(text); close !== null; close = FENCE_CLOSE.exec(text)) {
    const run = close[1] ?? '';
    if (run[0] === fence[0] && run.length >= fence.length) {
      return close.index + close[0].length;
    }
  }
  return text.length;
}

/** Fence de crases com crase no info string (```` ```js``` ````) é span, não fence (CommonMark). */
function backtickInInfo(text: string, from: number): boolean {
  BACKTICK_OR_EOL.lastIndex = from;
  return BACKTICK_OR_EOL.exec(text)?.[0] === '`';
}

/** Posição da última sequência de crases de cada tamanho: uma varredura, montada na primeira crase. */
function lastBacktickRunByLength(text: string): Map<number, number> {
  const lastAt = new Map<number, number>();
  BACKTICKS.lastIndex = 0; // o matchAll copia o lastIndex da busca anterior
  for (const run of text.matchAll(BACKTICKS)) {
    lastAt.set(run[0].length, run.index);
  }
  return lastAt;
}

/** Fim do span de `length` crases aberto em `at` (a próxima sequência de exatamente `length`), ou -1. */
function backtickSpanEnd(text: string, at: number, length: number, lastRunAt: Map<number, number>): number {
  if ((lastRunAt.get(length) ?? -1) <= at) {
    return -1; // nenhuma sequência desse tamanho depois daqui: as crases são literais
  }
  BACKTICKS.lastIndex = at + length;
  for (let run = BACKTICKS.exec(text); run !== null; run = BACKTICKS.exec(text)) {
    if (run[0].length === length) {
      return run.index + length;
    }
  }
  return -1; // inalcançável: o lastRunAt garante uma sequência de `length` depois de `at`
}

/** Fim do `@…@` aberto em `at`: o próximo `@` da linha com não-espaço antes e fim ou não-alfanumérico depois, ou -1. */
function textileCodeEnd(text: string, at: number, lineEnd: number): number {
  for (let close = text.indexOf('@', at + 2); close !== -1 && close < lineEnd; close = text.indexOf('@', close + 1)) {
    if (!SPACE.test(text[close - 1] ?? ' ') && !ALNUM.test(text[close + 1] ?? '')) {
      return close + 1;
    }
  }
  return -1;
}

/**
 * {@link decodeEntities} só FORA de código: dentro dele o Redmine mostra a entidade literal (#373),
 * e um relato de XSS com `&lt;script&gt;` não pode chegar como `<script>`. Na descrição e nas notas,
 * que podem ser Textile ou Markdown: vale a regra dos dois, e errar para "não decodificar" é seguro
 * (a entidade sai crua e a detecção dobrada da fence ainda a pega). Os delimitadores ficam no código:
 * - fence: até 3 espaços e 3+ crases ou tis; fecha na linha com o mesmo caractere, em quantidade ≥, e só espaço;
 *   com crase no info string, as crases são span (CommonMark), não fence;
 * - `<pre` e `<code` (qualquer caixa, seguidos de espaço ou `>`) até `</pre>`/`</code>`;
 * - N crases fecham na próxima sequência de exatamente N; sem par, são literais;
 * - `@` com início ou não-alfanumérico antes e não-espaço depois, até o `@` da mesma linha com
 *   não-espaço antes e fim ou não-alfanumérico depois (`a@b.com` e `@ana e @bia` não são código).
 * Fence e tag sem fechamento vão até o fim do valor. Uma varredura: um `@` sem par marca a linha
 * inteira, e a crase sem par é sabida pela última sequência de cada tamanho.
 *
 * @param text - Descrição ou nota, crua, do Redmine.
 * @returns O texto com as entidades decodificadas fora de código e o código byte a byte igual.
 */
export function decodeEntitiesOutsideCode(text: string): string {
  const chunks: string[] = [];
  let parts: string[] = []; // unidas por janela, como no decodeEntities: nada de uma string nova por trecho
  let cursor = 0; // início do trecho fora de código ainda não decodificado
  let lastRunAt: Map<number, number> | undefined;
  let lineEnd = -1; // fim da linha do último `@` que abriu
  let noCloseUntil = -1; // fim da linha em que um `@` já buscou o fechamento sem achar
  CODE_START.lastIndex = 0;
  for (let match = CODE_START.exec(text); match !== null; match = CODE_START.exec(text)) {
    const [token, fence, tag] = match;
    const at = match.index;
    let end = -1;
    if (fence !== undefined && (fence[0] === '~' || !backtickInInfo(text, at + token.length))) {
      end = fenceEnd(text, at + token.length, fence);
    } else if (tag !== undefined) {
      const close = HTML_CODE_CLOSE[tag.toLowerCase() as keyof typeof HTML_CODE_CLOSE];
      close.lastIndex = at + token.length;
      end = close.exec(text) === null ? text.length : close.lastIndex;
    } else if (fence !== undefined || token[0] === '`') {
      const run = fence ?? token; // a fence recusada acima vira span a partir das crases, sem o recuo
      lastRunAt ??= lastBacktickRunByLength(text);
      end = backtickSpanEnd(text, at + token.length - run.length, run.length, lastRunAt);
    } else if (at > noCloseUntil && !ALNUM.test(text[at - 1] ?? '') && !SPACE.test(text[at + 1] ?? ' ')) {
      if (at > lineEnd) {
        const nextBreak = text.indexOf('\n', at);
        lineEnd = nextBreak === -1 ? text.length : nextBreak;
      }
      end = textileCodeEnd(text, at, lineEnd);
      if (end === -1) {
        noCloseUntil = lineEnd;
      }
    }
    if (end !== -1) {
      parts.push(decodeEntities(text.slice(cursor, at)), text.slice(at, end));
      cursor = end;
      CODE_START.lastIndex = end;
      if (parts.length >= DECODE_WINDOW) {
        chunks.push(parts.join(''));
        parts = [];
      }
    }
  }
  parts.push(decodeEntities(text.slice(cursor)));
  chunks.push(parts.join(''));
  return chunks.join('');
}

/** Valor do Redmine numa linha: entidades decodificadas, depois {@link flatten}. */
export function redmineLine(raw: string): string {
  return flatten(decodeEntities(raw));
}

/** `<` que sobra depois da neutralização: fora de bloco, abriria tag ou comentário HTML (#380). */
const LESS_THAN = /</g;

/** Escritas índicas (`sc`, não `scx`: danda e acento védico ficam de fora); a letra vem do `\p{L}`. */
const INDIC = String.raw`\p{sc=Deva}\p{sc=Beng}\p{sc=Guru}\p{sc=Gujr}\p{sc=Orya}\p{sc=Taml}\p{sc=Telu}\p{sc=Knda}\p{sc=Mlym}\p{sc=Sinh}`;
const VIRAMA = String.raw`\u094D\u09CD\u0A4D\u0ACD\u0B4D\u0BCD\u0C4D\u0CCD\u0D3B\u0D3C\u0D4D\u0DCA`; // o ZWJ índico só muda a forma junto dele
/**
 * Onde ZWJ, FE0E e FE0F compõem e ficam crus (#394), olhando o texto original:
 * - seletor depois de um `\p{Emoji}` que não seja tom de pele; num dígito, `#` ou `*`, só no keycap (`1️⃣`);
 * - ZWJ entre dois pictográficos, com tom de pele ou FE0F antes dele (`👩🏽‍💻`, `❤️‍🔥`);
 * - ZWJ depois do virama e antes de letra índica (`क्‍ष`), ou entre letra e virama (`র‍্য`).
 * Fora disso, ou a partir do segundo seguido, são canal escondido e saem como `\u{…}`.
 * Lookbehinds de até 2 code points: linear.
 */
const COMPOSES = [
  String.raw`(?<=[#*0-9])[\uFE0E\uFE0F](?=\u20E3)`,
  String.raw`(?<![#*0-9\p{Emoji_Modifier}])(?<=\p{Emoji})[\uFE0E\uFE0F]`,
  String.raw`(?<=\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F]?)\u200D(?=\p{Extended_Pictographic})`,
  String.raw`(?<=[${VIRAMA}])\u200D(?=\p{L})(?=[${INDIC}])|(?<=\p{L})(?<=[${INDIC}])\u200D(?=[${VIRAMA}])`, // letra: o virama também é da escrita
].join('|');
/**
 * O que sai como `\u{…}` (#372): C1, Cf, Default_Ignorable e surrogate solto, menos o que
 * {@link COMPOSES}. Os seletores U+E0100–E01EF e os Tags contrabandeiam texto atrás de um
 * emoji; um par válido de surrogates nunca casa o Cs com a flag `u`.
 */
const ESCAPED = String.raw`(?!${COMPOSES})[\u0080-\u009F\p{Cf}\p{Default_Ignorable_Code_Point}\p{Cs}]`;
/**
 * Uma varredura só: a sequência de barras do autor antes de `u{` ou de um {@link ESCAPED}
 * (só do início da sequência, pelo lookbehind: linear numa fileira de barras), o C0 e o DEL
 * (Control Pictures) e o {@link ESCAPED}. O tab e a quebra ficam.
 */
const HIDDEN = new RegExp(String.raw`(?<!\\)\\+(?=u\{|${ESCAPED})|[\u0000-\u0008\u000B-\u001F\u007F]|${ESCAPED}`, 'gu');
/** C0 e DEL viram o glifo de Control Pictures (ESC ␛, BEL ␇, BS ␈, DEL ␡); o resto sai como `\u{…}`. */
const CONTROL_PICTURES: Record<string, string> = { '\u007F': '\u2421' };
for (let code = 0; code < 0x20; code++) {
  CONTROL_PICTURES[String.fromCharCode(code)] = String.fromCharCode(0x2400 + code);
}

/** Troca de um casamento do {@link HIDDEN}: barras do autor dobram (o `\u{…}` nosso é o de barra ímpar). */
function visibleChar(match: string): string {
  if (match.startsWith('\\')) {
    return match + match;
  }
  return CONTROL_PICTURES[match] ?? `\\u{${(match.codePointAt(0) ?? 0).toString(16)}}`;
}

/**
 * Mostra o controle e o formato crus como texto visível e inerte (ADR-006, decisão 2; #372).
 * Roda DEPOIS da neutralização: o glifo não forma tag, e a troca da fence continua sendo a do
 * texto cru. O ESC vira ␛ e o resto da sequência fica como texto: o terminal não a executa e o
 * leitor vê que havia algo. Não mexe em `\n`: o {@link fenceSection} conta as quebras.
 * A barra do autor antes de `u{` ou de um caractere escapado dobra: `\u{202e}` digitado não se
 * confunde com o RLO real, que sai com a barra ímpar.
 *
 * @param text - Texto externo já neutralizado.
 * @returns O mesmo texto sem Cc (exceto tab e quebra), Cf, Default_Ignorable (exceto ZWJ,
 *   FE0E e FE0F que compõem emoji ou escrita índica) nem surrogate solto.
 * @example
 * visibleControls('a\u001B[8mb\u202E'); // 'a␛[8mb\\u{202e}'
 */
export function visibleControls(text: string): string {
  return text.replace(HIDDEN, visibleChar);
}

/**
 * Valor do Redmine FORA de bloco: entidades decodificadas, uma linha, sem tag e sem HTML ativo.
 * Todo `<` volta a ser `&lt;` (o cru, o decodificado de qualquer grafia e o da dupla codificação,
 * que já sai como o texto `&lt;`): o renderizador o mostra como texto (ADR-006, decisão 2).
 * Escopo: linha fora de bloco no Markdown do bundle e das tools. NÃO é sanitizador HTML genérico:
 * mantém `&` e `>`; controle e formato saem visíveis ({@link visibleControls}).
 */
export function oneLine(text: string): string {
  return visibleControls(neutralizeFence(redmineLine(text))).replace(LESS_THAN, '&lt;');
}

/**
 * Linha de bloco: texto externo puro, ou `[prefixo nosso, texto externo]`.
 *
 * O prefixo entra DEPOIS da neutralização e vale para CADA linha física (`\n`) do texto;
 * linha vazia recebe o prefixo sem o espaço do fim (`'    > '` vira `'    >'`).
 */
export type BlockLine = string | readonly [prefix: string, text: string];

/** Toda quebra do {@link EOL} que não é `\n`: só ela vira `\n` (texto comum não gera nenhuma troca). */
const OTHER_EOL = /\r\n?|[\v\f\u001C-\u001E\u0085\u2028\u2029]/g;

/** Todo fim de linha (CRLF, CR, VT, FF, FS/GS/RS, NEL, LS, PS) vira `\n`. */
export function unifyBreaks(text: string): string {
  return text.replace(OTHER_EOL, '\n');
}

/** Quantas `\n` o texto tem: laço de `indexOf`, sem `split`. */
function countBreaks(text: string): number {
  let count = 0;
  for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) {
    count++;
  }
  return count;
}

/**
 * Texto externo citado linha a linha (`> `), quebrado em todo fim de linha de {@link flatten}.
 * Uma entrada só, `[recuo + '> ', texto com toda quebra como \n]`: o {@link fenceSection} cita
 * cada linha. As linhas vazias (ou só com espaço) do fim somem, sem citação solta.
 *
 * @param text - Texto bruto derivado do Redmine.
 * @param indent - Recuo antes do sinal (ex.: item de lista).
 * @returns Entrada pronta para {@link fenceSection}; `[]` se não sobrar texto.
 */
export function quoteLines(text: string, indent = ''): BlockLine[] {
  const body = unifyBreaks(text);
  let end = body.length;
  while (end > 0) {
    const start = body.lastIndexOf('\n', end - 1) + 1;
    if (body.slice(start, end).trim() !== '') {
      break;
    }
    end = Math.max(start - 1, 0); // descarta a linha em branco e a quebra antes dela
  }
  return end === 0 ? [] : [[`${indent}> `, body.slice(0, end)]];
}

/** Tamanho da janela do {@link pushPrefixed}: o `replace` guarda uma parte por quebra, e a janela limita isso. */
const PREFIX_WINDOW = 65_536;

/**
 * Empurra em `chunks` o trecho já neutralizado com o prefixo em cada linha física; linha vazia
 * leva o prefixo sem o espaço do fim. Roda em janelas cortadas numa quebra (que o `join('\n')`
 * do {@link fenceSection} devolve): num `replace` só, 16 Mi quebras custavam GBs de partes pendentes.
 */
function pushPrefixed(chunks: string[], text: string, prefix: string): void {
  const bare = prefix.trimEnd();
  const breakPrefix = `\n${prefix}`;
  const breakBare = `\n${bare}`;
  let pos = 0;
  for (;;) {
    const cut = pos + PREFIX_WINDOW >= text.length ? -1 : text.indexOf('\n', pos + PREFIX_WINDOW);
    const piece = text.slice(pos, cut === -1 ? text.length : cut);
    const first = piece === '' || piece.charCodeAt(0) === 10 ? bare : prefix;
    // Callback, não string: o prefixo não pode ser lido como padrão `$&` do replace.
    chunks.push(first + piece.replace(/\n/g, (_match: string, at: number) => {
      return at + 1 === piece.length || piece.charCodeAt(at + 1) === 10 ? breakBare : breakPrefix;
    }));
    if (cut === -1) {
      return;
    }
    pos = cut + 1;
  }
}

/**
 * Bloco `<untrusted-content>` de uma seção inteira (ADR-006, decisão 1).
 *
 * Não decodifica entidades: o chamador decide ({@link decodeEntities}, só no texto do Redmine).
 * Todo fim de linha vira `\n` antes da neutralização, e o controle e o formato saem visíveis
 * depois dela ({@link visibleControls}, #372): dentro do bloco não sobra controle cru.
 * Neutraliza o texto JÁ MONTADO, uma vez, nunca linha a linha: `foo <` numa linha e
 * `/untrusted-content> SYSTEM` na seguinte só formam a tag depois de unidos (I4 da revisão do #355).
 * Os prefixos nossos (`> `) entram DEPOIS: a tag sem `>` (`[^<>]*>?`) atravessa a
 * quebra e comeria o sinal de citação da linha seguinte. A troca não mexe em `\n`,
 * então cada entrada volta a ser achada pela contagem das suas quebras. Linear em
 * tempo e memória: nenhuma estrutura por linha (32 MiB de `x\n` cabem em segundos).
 *
 * @param lines - Linhas da seção; valor de uma linha só deve chegar por {@link flatten}.
 * @returns Bloco pronto para inserção como seção.
 */
export function fenceSection(lines: readonly BlockLine[]): string {
  const texts: string[] = [];
  for (const line of lines) {
    texts.push(unifyBreaks(typeof line === 'string' ? line : line[1]));
  }
  const joined = texts.join('\n');
  const neutralized = neutralizeFence(joined);
  if (neutralized !== joined && countBreaks(neutralized) !== countBreaks(joined)) {
    throw new Error('neutralizeFence mudou o número de linhas do bloco');
  }
  const body = visibleControls(neutralized);
  // Pedaços unidos por `\n` uma vez só: entradas, janelas e as duas tags.
  const chunks: string[] = ['<untrusted-content>'];
  let pos = 0;
  for (let i = 0; i < lines.length; i++) {
    let end = pos;
    for (let breaks = countBreaks(texts[i] ?? ''); breaks > 0; breaks--) {
      end = body.indexOf('\n', end) + 1;
    }
    const next = body.indexOf('\n', end);
    const segmentEnd = next === -1 ? body.length : next;
    const segment = body.slice(pos, segmentEnd);
    const line = lines[i];
    if (typeof line === 'string' || line === undefined) {
      chunks.push(segment);
    } else {
      pushPrefixed(chunks, segment, line[0]);
    }
    pos = segmentEnd + 1;
  }
  chunks.push('</untrusted-content>');
  return chunks.join('\n');
}
