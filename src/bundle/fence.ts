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

import { codePointAt, decode, entityAt, ESC_OR_C1, fold, foldUnit, HAS_ESC_OR_C1, TAG_NAME, type View } from './fence-fold.js';

/** Leituras: some a CSI inteira (o terminal), só o introdutor, ou nada (crua, null: controle invisível vira espaço). */
const CSI_FULL = /(?:\u001B\[|\u009B)[0-?]*[ -/]*[@-~]/y;
const CSI_INTRO = /\u001B\[|\u009B/y;
const CSI_ENTITY = /&#(?:x0*(?:1b|9b)|0*(?:27|155))/i; // entidade que PODE ser ESC/C1 (o prefixo basta: é só um atalho)
const CSI_SPANS = new RegExp(CSI_FULL.source, 'g');
/** Controle invisível: sem ele, a leitura crua é igual à do terminal (a decodificação das duas também) e não roda. */
const HAS_INVISIBLE = /[\p{Cf}\p{Default_Ignorable_Code_Point}]|(?![\t\n\r])\p{Cc}/u;
/** Só estes produzem `<` na visão dobrada: atalho para o texto comum. */
const MAY_OPEN = /[<&\u226E\uFE64\uFF1C\uFF06\uFE60]/; // ＆ e ﹠ viram & na NFKD
/**
 * Regex do D4 sem o `\s*\/?\s*` (quadrático numa sequência de espaços), aceitando
 * barras repetidas e `\` (a forma `<\/` do JSON), `[^<>]` (um `<` interno abre o
 * próximo casamento) e `>` opcional (um prefixo solto engole a tag real seguinte).
 * Depois do nome, não atravessa LF, CR, LS e PS: o `>` de outra linha não é da tag (#406).
 * VT, FF e NEL ela atravessa (risco aceito, só cosmético): a dobra os tira ou os faz espaço.
 */
const FENCE_TAG = new RegExp(String.raw`<\s*(?:[/\\]\s*)*${TAG_NAME.source}\b[^<>\n\r\u2028\u2029]*>?`, 'gi');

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
    if ((csi === CSI_INTRO && !HAS_ESC_OR_C1.test(text)) || (csi === null && !HAS_INVISIBLE.test(text))) continue;
    const view = fold(text, csi, at);
    markDelimiters(view, glyphs); // sem decodificar: o terminal mostra &shy; como texto, e o nome acaba ali
    if (at !== null || !view.text.includes('&')) {
      continue;
    }
    const decoded = decode(view.text, view.origin, true, false); // a entidade de invisível some
    if (decoded === null) {
      continue; // sem o nome aqui, também sem ele com o invisível como espaço
    }
    markDelimiters(decoded, glyphs);
    const spaced = decode(view.text, view.origin, true, true); // ou separa como espaço: content&shy;x
    if (spaced !== null) {
      markDelimiters(spaced, glyphs);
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
  if (text.includes('&') && (HAS_ESC_OR_C1.test(text) || CSI_ENTITY.test(text))) {
    const decoded = decode(text, null, false, false);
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
 * A saída só é segura depois do {@link visibleControls}: um leitor que tira todo controle ainda
 * pode ver tag nela (ADR-006, riscos aceitos da #406). Todo ponto de chamada aplica os dois.
 *
 * @param text - Conteúdo bruto derivado do Redmine.
 * @returns O mesmo texto, com os delimitadores de cada tag trocados por U+2039/U+203A.
 */
export function neutralizeFence(text: string): string {
  if (!MAY_OPEN.test(text)) return text;
  const out = swapDelimiters(text);
  if (out === text || (!HAS_INVISIBLE.test(text) && !text.includes('&')) || swapDelimiters(out) === out) return out; // & pode ser entidade de invisível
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
 * Tabela à parte da NAMED (fence-fold.ts), que guarda o valor DOBRADO e serve só para detectar. Sem as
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

/** Onde o código pode começar: fence no início da linha (até 3 espaços), recuo de 4 colunas numa linha com texto, sequência de crases, `<pre`/`<code` ou `@`. */
const CODE_START = /^ {0,3}(`{3,}|~{3,})|^( {0,3}\t| {4})(?=[ \t]*\S)|`+|<(pre|code)(?=[\s>])|@/gim;
/**
 * Linha depois da qual o recuo abre bloco (CommonMark): em branco, heading ATX, linha de fence, `---`/`***`/`___` ou
 * sublinhado setext (`===`, `-`). Sticky e sem `^`: vale também depois do prefixo de contêiner. Sem grupo repetido:
 * o `(?:-[ \t]*){3,}` de antes estourava a pilha da regex numa linha de 8 MiB (#419).
 */
const INDENTED_AFTER = /(?:[ \t]*| {0,3}(?:#{1,6}(?:[ \t].*)?|`{3,}.*|~{3,}.*|-[ \t]*-[ \t]*-[- \t]*|\*[ \t]*\*[ \t]*\*[* \t]*|_[ \t]*_[ \t]*_[_ \t]*|=+[ \t]*|-+[ \t]*))$/my;
/** Primeira linha que não continua o bloco indentado: nem recuada em 4 colunas, nem em branco. */
const INDENTED_CLOSE = /^(?! {0,3}\t| {4}|[ \t]*$)/gm;
/** CRLF e CR: as quebras que o Redmine vê (o redcloth3 normaliza as duas; LS e PS ele não quebra). */
const CR_BREAK = /\r\n?/g;
/** CRLF: no CommonMark do Redmine vira LF, e o CR que sobra, solto, some sem quebrar a linha (#419). */
const CRLF = /\r\n/g;
const LONE_CR = /\r/g;
/** LS e PS no CommonMark do Redmine, que não quebra a linha neles: U+FFFF é texto para o `^`, o `$` e o `\S` (#419). */
const NOT_A_BREAK = '\uFFFF';
/** Controles que o `flush_left` do Textile apaga (`[[:cntrl:]]`, Cc), menos tab e quebra; a troca de CR e tab e o `^ +$` rodam antes (#419). */
const TEXTILE_CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
/** Comentário HTML, que o `remove_html_comments` do redcloth3 apaga depois do `flush_left` e antes do `blocks` (#419). */
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
/** LS e PS: o `^` com `m` já os vê como quebra; sem trocar, o recuo volta ao `\n` anterior (quadrático). */
const LINE_SEPARATOR = /[\u2028\u2029]/g;
/** Linha que pode fechar uma fence: até 3 espaços, crases ou tis, e só espaço depois. */
const FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/gm;
/** Abertura de fence na posição (sticky), depois do prefixo de contêiner (#419). */
const FENCE_AT = / {0,3}(`{3,}|~{3,})/y;
/** Fechamento de fence na posição (sticky): o {@link FENCE_CLOSE} sem o `^`. */
const FENCE_CLOSE_AT = / {0,3}(`{3,}|~{3,})[ \t]*$/my;
/** Primeiro caractere de contêiner na posição (sticky), até 3 espaços depois: `>`, `-`, `+`, `*` ou dígito. */
const CONTAINER_START = / {0,3}[->+*0-9]/y;
const NO_CONTAINER: readonly number[] = [];
/** O que abre algo depois do recuo da linha de continuação de item (sticky): contêiner ou fence (#419). */
const CONTINUATION_OPEN = /[->+*0-9`~]/y;
/** Marcador de lista do CommonMark na posição (sticky): `-`, `+`, `*` ou até 9 dígitos com `.` ou `)`, e espaço, tab ou fim de linha depois. */
const LIST_MARKER = /(?:[-+*]|\d{1,9}[.)])(?=[ \t]|$)/my;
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

/** O recuo em `at` (início de linha) abre bloco: início do valor, ou a linha anterior é um {@link INDENTED_AFTER}. */
function opensIndented(text: string, at: number): boolean {
  if (at === 0) {
    return true;
  }
  INDENTED_AFTER.lastIndex = at < 2 ? 0 : text.lastIndexOf('\n', at - 2) + 1; // início da linha anterior
  return INDENTED_AFTER.test(text);
}

/** Fim do bloco indentado aberto em `at`: o início da primeira linha que não o continua, ou o fim do texto. */
function indentedEnd(text: string, at: number): number {
  INDENTED_CLOSE.lastIndex = at;
  return INDENTED_CLOSE.exec(text)?.index ?? text.length;
}

/** Fence de crases com crase no info string (```` ```js``` ````) é span, não fence (CommonMark). */
function backtickInInfo(text: string, from: number): boolean {
  BACKTICK_OR_EOL.lastIndex = from;
  return BACKTICK_OR_EOL.exec(text)?.[0] === '`';
}

/** Posição da última sequência de crases de cada tamanho em `[from, limit)`: uma varredura, montada na primeira crase. */
function lastBacktickRunByLength(text: string, from: number, limit: number): Map<number, number> {
  const lastAt = new Map<number, number>();
  BACKTICKS.lastIndex = from;
  for (let run = BACKTICKS.exec(text); run !== null && run.index < limit; run = BACKTICKS.exec(text)) {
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

/** Quantos `>` um {@link containerPrefix} tem. */
function quoteDepth(shape: readonly number[]): number {
  let depth = 0;
  for (const container of shape) {
    if (container < 0) {
      depth -= container;
    }
  }
  return depth;
}

/** Um {@link containerPrefix} tem item de lista? */
function hasListItem(shape: readonly number[]): boolean {
  for (const container of shape) {
    if (container > 0) {
      return true;
    }
  }
  return false;
}

/**
 * Fim do parágrafo do CommonMark em que `from` está, para o span de crases não atravessar bloco (#419): o fim da
 * linha, se ela é um bloco de uma linha só ({@link INDENTED_AFTER}: heading, fence, `---`), ou o início da próxima
 * que quebra o parágrafo: {@link INDENTED_AFTER} depois do prefixo de contêiner, item de lista ou outro nível de
 * citação. Na dúvida, quebra: a leitura é a mais, então o span recusado não tira código da união.
 */
function paragraphEnd(text: string, from: number): number {
  const lineEnd = text.indexOf('\n', from);
  if (lineEnd === -1) {
    return text.length;
  }
  const first = containerPrefix(text, text.lastIndexOf('\n', from) + 1);
  INDENTED_AFTER.lastIndex = first.end;
  if (INDENTED_AFTER.test(text)) {
    return lineEnd;
  }
  const depth = quoteDepth(first.shape);
  for (let at = lineEnd + 1; at < text.length; ) {
    const line = containerPrefix(text, at);
    INDENTED_AFTER.lastIndex = line.end;
    if (hasListItem(line.shape) || quoteDepth(line.shape) !== depth || INDENTED_AFTER.test(text)) {
      return at;
    }
    const next = text.indexOf('\n', at);
    if (next === -1) {
      return text.length;
    }
    at = next + 1;
  }
  return text.length;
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
 * Trechos de código de uma leitura do texto, como `[início, fim, …]` em ordem e sem sobreposição.
 * Uma varredura: um `@` sem par marca a linha inteira, e a crase sem par é sabida pela última
 * sequência de cada tamanho. Com `indented`, vale o bloco indentado do CommonMark; com `blockSpans`, o span de
 * crases não atravessa parágrafo ({@link paragraphEnd}), como no CommonMark (#419).
 */
function codeRanges(text: string, indented: boolean, blockSpans = false): number[] {
  const ranges: number[] = [];
  let lastRunAt: Map<number, number> | undefined;
  let spanLimit = 0; // com `blockSpans`, o fim do parágrafo em que o lastRunAt vale
  let lineEnd = -1; // fim da linha do último `@` que abriu
  let noCloseUntil = -1; // fim da linha em que um `@` já buscou o fechamento sem achar
  CODE_START.lastIndex = 0;
  for (let match = CODE_START.exec(text); match !== null; match = CODE_START.exec(text)) {
    const [token, fence, indent, tag] = match;
    const at = match.index;
    let end = -1;
    if (indent !== undefined) {
      end = indented && opensIndented(text, at) ? indentedEnd(text, at) : -1; // recusado, só o recuo foi consumido
    } else if (fence !== undefined && (fence[0] === '~' || !backtickInInfo(text, at + token.length))) {
      end = fenceEnd(text, at + token.length, fence);
    } else if (tag !== undefined) {
      const close = HTML_CODE_CLOSE[tag.toLowerCase() as keyof typeof HTML_CODE_CLOSE];
      close.lastIndex = at + token.length;
      end = close.exec(text) === null ? text.length : close.lastIndex;
    } else if (fence !== undefined || token[0] === '`') {
      const run = fence ?? token; // a fence recusada acima vira span a partir das crases, sem o recuo
      const from = at + token.length - run.length;
      if (blockSpans && from >= spanLimit) {
        spanLimit = paragraphEnd(text, from);
        lastRunAt = lastBacktickRunByLength(text, from, spanLimit);
      }
      lastRunAt ??= lastBacktickRunByLength(text, 0, text.length);
      end = backtickSpanEnd(text, from, run.length, lastRunAt);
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
      ranges.push(at, end);
      CODE_START.lastIndex = end;
    }
  }
  return ranges;
}

/** Tag cujo conteúdo o redcloth3 escapa (OFFTAGS), como no `OFFTAG_MATCH`: minúsculas e `\b` depois do nome (`<kbd/>`, `<pre-x>`). */
const OFFTAG = /<(pre|code|kbd|notextile)\b/g;
const OFFTAG_CLOSE = { pre: /<\/pre\s*>/g, code: /<\/code\s*>/g, kbd: /<\/kbd\s*>/g, notextile: /<\/notextile\s*>/g } as const; // sem /i, ao contrário do HTML_CODE_CLOSE
/** Onde o `OFFTAG_MATCH` corta os trechos: `<` ou `</`, o nome em minúsculas (o `OFFTAGS` embutido não herda o /i), `\b` e um não-palavra (#419). */
const OFFTAG_EDGE = /<(\/?)(code|pre|kbd|notextile)\b(?=\W)/g;
/** `==` do notextile do Textile: no início da linha ou depois de espaço, seguido de algo que não `=`. */
const NOTEXTILE_OPEN = /(?<=^|\s)==(?=[^=])/gm;
/** Recuo de 4 colunas numa linha com texto, a partir da posição (sticky): o mesmo do {@link CODE_START}. */
const INDENTED_TEXT = /(?: {0,3}\t| {4})[ \t]*\S/y;

/**
 * Trechos de `<pre>`, `<code>`, `<kbd>` e `<notextile>` do Textile, cada um até o próprio fechamento (ou o fim).
 * A abertura vai até o primeiro `>`, como no redcloth3: um `</kbd>` antes dele é parte dela e não fecha.
 * Passada à parte, como {@link notextileRanges} e {@link quoteRanges}: no {@link CODE_START}, varrido da
 * esquerda para a direita, uma forma nova engolia a abertura do código seguinte (`== … ```js … == …`) (#413).
 */
function offtagRanges(text: string): number[] {
  const ranges: number[] = [];
  OFFTAG.lastIndex = 0;
  for (let match = OFFTAG.exec(text); match !== null; match = OFFTAG.exec(text)) {
    const close = OFFTAG_CLOSE[(match[1] ?? '').toLowerCase() as keyof typeof OFFTAG_CLOSE];
    const openEnd = text.indexOf('>', match.index + match[0].length);
    close.lastIndex = openEnd + 1;
    const end = openEnd === -1 || close.exec(text) === null ? text.length : close.lastIndex;
    ranges.push(match.index, end);
    OFFTAG.lastIndex = end;
  }
  return ranges;
}

/**
 * Trechos que o `rip_offtags` do redcloth3 escapa, com o aninhamento (#419): a abertura (`<tag` até o 1º `>`) e o
 * fechamento exato (`</tag>`) mexem no `codepre`, e o trecho de cada um vai até o próximo `<tag` ou `</tag`. O da
 * abertura sai escapado; o do fechamento, só se a conta menos as tags distintas abertas ainda for positiva, e é aí
 * que o `<kbd>` dentro de `<kbd>` não fecha no 1º `</kbd>`. Onde o token não casa (`</kbd >`, `<kbd` sem `>`), o
 * texto até o próximo `<tag` não é escapado.
 */
function nestedOfftagRanges(text: string): number[] {
  const ranges: number[] = [];
  const open = new Set<string>(); // as tags distintas abertas (`used_offtags`)
  let depth = 0; // o `codepre`
  let nextGt = -1; // o próximo `>` já achado: a busca só avança
  OFFTAG_EDGE.lastIndex = 0;
  for (let edge = OFFTAG_EDGE.exec(text); edge !== null; ) {
    const at = edge.index;
    const nameEnd = at + edge[0].length;
    let end = -1; // fim do token, se ele casou
    let escaped = false;
    if (edge[1] === '/' && text[nameEnd] === '>') {
      end = nameEnd + 1;
      escaped = depth - open.size > 0;
      if (depth > 0 && --depth === 0) {
        open.clear();
      }
    } else if (edge[1] === '') {
      if (nextGt < nameEnd) {
        const gt = text.indexOf('>', nameEnd);
        nextGt = gt === -1 ? text.length : gt;
      }
      if (nextGt < text.length) {
        end = nextGt + 1;
        depth++;
        open.add(edge[2] ?? '');
        escaped = true;
      }
    }
    OFFTAG_EDGE.lastIndex = end === -1 ? at + 1 : end;
    edge = OFFTAG_EDGE.exec(text);
    if (escaped) {
      ranges.push(at, edge === null ? text.length : edge.index);
    }
  }
  return ranges;
}

/**
 * Trechos `==…==` do Textile: até o próximo `==`, mesmo em outra linha, com ao menos um caractere entre os pares.
 * O `==` que fecha pode abrir o par seguinte: com `=` e quebra no meio, o redcloth3 não casa o primeiro par e o
 * segundo `==` abre o dele. Os trechos se sobrepõem em 2, e o {@link unionRanges} os funde.
 */
function notextileRanges(text: string): number[] {
  const ranges: number[] = [];
  const lastPairAt = text.lastIndexOf('=='); // a abertura depois dele não tem par: para, sem varrer o resto
  NOTEXTILE_OPEN.lastIndex = 0;
  for (let match = NOTEXTILE_OPEN.exec(text); match !== null && match.index + 3 <= lastPairAt; match = NOTEXTILE_OPEN.exec(text)) {
    const end = text.indexOf('==', match.index + 3) + 2;
    ranges.push(match.index, end);
    NOTEXTILE_OPEN.lastIndex = end - 2;
  }
  return ranges;
}

/**
 * Fim do prefixo de citação em `at` (início de linha): `>` com até 3 espaços antes e o espaço opcional depois,
 * repetido; `at` se não houver `>`. Laço, não regex: a repetição empilha um retrocesso por `>` e estoura a
 * pilha numa linha de 8 MiB. O espaço depois do `>` é dele: `>    x` é parágrafo, `>     x` é código.
 */
function quotePrefixEnd(text: string, at: number): number {
  let end = at;
  for (let next = quoteMarkerEnd(text, end); next > end; next = quoteMarkerEnd(text, end)) {
    end = next;
  }
  return end;
}

/** Fim de um marcador de citação em `at`: até 3 espaços, `>` e o espaço opcional depois; `at` se não houver. */
function quoteMarkerEnd(text: string, at: number): number {
  let i = at;
  while (i - at < 3 && text[i] === ' ') {
    i++;
  }
  if (text[i] !== '>') {
    return at;
  }
  return text[i + 1] === ' ' ? i + 2 : i + 1;
}

/** A linha em `at` tem texto recuado em 4 colunas? */
function indentedText(text: string, at: number): boolean {
  INDENTED_TEXT.lastIndex = at;
  return INDENTED_TEXT.test(text);
}

/**
 * Código dentro e logo depois de citação (CommonMark): a linha citada com recuo de 4 colunas depois do `> ` é
 * código, mesmo continuando um parágrafo citado (lado seguro), e o recuo na linha seguinte à citação abre bloco
 * indentado. Tab depois do `>` conta como recuo (no CommonMark seriam 2 colunas; lado seguro).
 */
function quoteRanges(text: string): number[] {
  const ranges: number[] = [];
  let quoted = false; // a linha anterior é de citação
  for (let at = 0; at < text.length; ) {
    const lineBreak = text.indexOf('\n', at);
    const lineEnd = lineBreak === -1 ? text.length : lineBreak;
    const body = quotePrefixEnd(text, at);
    let next = lineEnd + 1;
    if (body > at) {
      if (indentedText(text, body)) {
        ranges.push(at, lineEnd);
      }
      quoted = true;
    } else {
      if (quoted && indentedText(text, at)) {
        next = indentedEnd(text, at); // início da linha que não continua o bloco
        ranges.push(at, next);
      }
      quoted = false;
    }
    at = next;
  }
  return ranges;
}

/**
 * Prefixo de contêiner do CommonMark na linha em `at` (#419): marcadores de citação e de lista, em qualquer ordem e
 * repetidos. Em `shape`, os `>` seguidos somam -1 cada, e cada item de lista guarda a largura dele, o recuo que a
 * continuação precisa ter: o recuo antes, o marcador e de 1 a 4 espaços depois (1 se forem 5 ou mais, quando o item
 * começa com código indentado, ou se a linha acaba no marcador).
 */
function containerPrefix(text: string, at: number): { end: number; shape: readonly number[] } {
  CONTAINER_START.lastIndex = at;
  if (!CONTAINER_START.test(text)) {
    return { end: at, shape: NO_CONTAINER }; // a linha comum, quase todas: sem alocar o `shape`
  }
  const shape: number[] = [];
  let end = at;
  for (;;) {
    const quoted = quoteMarkerEnd(text, end);
    if (quoted > end) {
      const last = shape.length - 1;
      if ((shape[last] ?? 0) < 0) {
        shape[last] = (shape[last] ?? 0) - 1;
      } else {
        shape.push(-1);
      }
      end = quoted;
      continue;
    }
    let marker = end;
    while (marker - end < 3 && text[marker] === ' ') {
      marker++;
    }
    LIST_MARKER.lastIndex = marker;
    if (!LIST_MARKER.test(text)) {
      return { end, shape };
    }
    const markerEnd = LIST_MARKER.lastIndex;
    let spaces = 0;
    while (spaces < 5 && text[markerEnd + spaces] === ' ') {
      spaces++;
    }
    const rest = text[markerEnd + spaces];
    const gap = spaces >= 1 && spaces <= 4 && rest !== '\n' && rest !== undefined ? spaces : 1;
    shape.push(markerEnd + gap - end);
    end = markerEnd + (spaces > 0 || text[markerEnd] === '\t' ? gap : 0); // sem passar da quebra
  }
}

/** A linha `[at, lineEnd)` só tem espaço e tab, ou nada. */
function spacesOnly(text: string, at: number, lineEnd: number): boolean {
  for (let i = at; i < lineEnd; i++) {
    if (text[i] !== ' ' && text[i] !== '\t') {
      return false;
    }
  }
  return true;
}

/**
 * Onde começa o conteúdo da linha em `at` dentro dos contêineres `shape` de uma fence (#419): cada `>` precisa estar
 * lá e cada item precisa do recuo dele, menos na linha em branco. -1 se um contêiner acabou na linha: a fence não
 * continua preguiçosa. Tab no recuo do item: o contêiner segue e a linha não fecha a fence (lado seguro). Com o
 * índice do último `>` do `shape` em `lastQuote`, a linha em branco não custa um passo por contêiner (quadrático).
 */
function containedBody(text: string, at: number, lineEnd: number, shape: readonly number[], lastQuote: number): number {
  let pos = at;
  let textAt = -1; // o 1º não-espaço a partir de `pos`: cada varredura começa depois da anterior
  for (let i = 0; i < shape.length; i++) {
    const container = shape[i] ?? 0;
    for (let quotes = container; quotes < 0; quotes++) {
      const end = quoteMarkerEnd(text, pos);
      if (end === pos) {
        return -1;
      }
      pos = end;
    }
    if (container > 0 && textAt < pos) {
      textAt = pos;
      while (textAt < lineEnd && (text[textAt] === ' ' || text[textAt] === '\t')) {
        textAt++;
      }
    }
    if (container > 0 && textAt === lineEnd) {
      return lastQuote > i ? -1 : lineEnd; // linha em branco não acaba o item; um `>` depois dele, sim
    } else if (container > 0) {
      let columns = 0;
      while (columns < container && text[pos] === ' ') {
        columns++;
        pos++;
      }
      if (columns < container) {
        return text[pos] === '\t' ? lineEnd : -1;
      }
    }
  }
  return pos;
}

/**
 * Início da linha seguinte ao fim da fence `fence` aberta dentro dos contêineres `shape` (#419): depois da linha que
 * a fecha, com o mesmo prefixo e até 3 espaços; o início da linha em que um contêiner acaba; ou o fim do texto.
 */
function containedFenceEnd(text: string, from: number, fence: string, shape: readonly number[]): number {
  let lastQuote = -1;
  for (let i = 0; i < shape.length; i++) {
    if ((shape[i] ?? 0) < 0) {
      lastQuote = i;
    }
  }
  for (let at = from; at < text.length; ) {
    const lineBreak = text.indexOf('\n', at);
    const lineEnd = lineBreak === -1 ? text.length : lineBreak;
    const body = containedBody(text, at, lineEnd, shape, lastQuote);
    if (body === -1) {
      return at;
    }
    FENCE_CLOSE_AT.lastIndex = body;
    const close = FENCE_CLOSE_AT.exec(text)?.[1];
    if (close !== undefined && close[0] === fence[0] && close.length >= fence.length) {
      return lineEnd + 1;
    }
    at = lineEnd + 1;
  }
  return text.length;
}

/**
 * Coluna de conteúdo do item de lista cujo prefixo acaba em `end`, na coluna `column`: o item que acaba no marcador
 * tem conteúdo uma coluna adiante, e o tab junto do marcador vale até 4 colunas (folga do lado seguro).
 */
function itemColumn(text: string, end: number, lineEnd: number, column: number): number {
  if (end === lineEnd) {
    return column + 1;
  }
  return text[end - 1] === '\t' || text[end] === '\t' ? column + 3 : column;
}

/**
 * Prefixo da linha de continuação de item em `at`, depois do prefixo `outer` (#419): recuo de 4 colunas ou mais, até
 * 3 além de `items`, a maior coluna de conteúdo de item que pode estar aberto (`- a\n    ~~~`). O item ganha a menor
 * largura possível, o recuo menos 3 (no mínimo 2): a fence dele não acaba antes da do CommonMark numa linha do corpo
 * (lado seguro); a linha que a fecha, sim, se o item é mais largo (#428). Em `items`, a coluna do item que a linha
 * abre, ou 0. undefined se a linha não continua item.
 */
function continuationPrefix(
  text: string,
  at: number,
  lineEnd: number,
  outer: { end: number; shape: readonly number[] },
  items: number,
): { end: number; shape: readonly number[]; items: number } | undefined {
  let pos = outer.end;
  let column = pos - at;
  while (text[pos] === ' ' || text[pos] === '\t') {
    column = text[pos] === '\t' ? column + 4 - (column % 4) : column + 1;
    pos++;
  }
  const indent = column - (outer.end - at);
  CONTINUATION_OPEN.lastIndex = pos;
  if (indent < 4 || column > items + 3 || !CONTINUATION_OPEN.test(text)) {
    return undefined;
  }
  const inner = containerPrefix(text, pos);
  const opened = hasListItem(inner.shape) ? itemColumn(text, inner.end, lineEnd, column + inner.end - pos) : 0;
  FENCE_AT.lastIndex = inner.end;
  if (opened === 0 && !FENCE_AT.test(text) && !indentedText(text, inner.end)) {
    return undefined; // a linha não abre nada: a continuação comum não aloca o `shape`
  }
  return { end: inner.end, shape: [...outer.shape, Math.max(2, indent - 3), ...inner.shape], items: opened };
}

/**
 * Código dentro de item de lista e de citação, com os contêineres aninhados em qualquer ordem (CommonMark, #419): a
 * fence aberta depois do prefixo de contêiner, até {@link containedFenceEnd}, e a linha com recuo de 4 colunas
 * depois de um marcador de lista (`-     x`, `- >     x`), com as linhas recuadas que a seguem. A linha de
 * continuação de item também tem prefixo ({@link continuationPrefix}). A fence sem prefixo também conta: no
 * {@link codeRanges}, o `<pre` no meio do parágrafo a esconde, e o CommonMark a abre mesmo assim. A citação sem lista
 * fica com o {@link quoteRanges}. A lista acaba na linha sem recuo depois de linha em branco, ou no item na coluna 0.
 */
function containerRanges(text: string): number[] {
  const ranges: number[] = [];
  let items = 0; // a maior coluna de conteúdo de item que pode estar aberto; 0 sem lista
  let blank = false; // a linha anterior está em branco
  for (let at = 0; at < text.length; ) {
    const lineBreak = text.indexOf('\n', at);
    const lineEnd = lineBreak === -1 ? text.length : lineBreak;
    let next = lineEnd + 1;
    let prefix = containerPrefix(text, at);
    const indented = text[at] === ' ' || text[at] === '\t';
    if (hasListItem(prefix.shape)) {
      const column = itemColumn(text, prefix.end, lineEnd, prefix.end - at);
      items = indented ? Math.max(items, column) : column; // o item na coluna 0 fecha os outros
    } else if (blank && !indented && at < lineEnd) {
      items = 0;
    }
    FENCE_AT.lastIndex = prefix.end;
    let fence = FENCE_AT.exec(text)?.[1];
    if (fence === undefined && items > 0 && !hasListItem(prefix.shape)) {
      const continued = continuationPrefix(text, at, lineEnd, prefix, items);
      if (continued !== undefined) {
        prefix = continued;
        items = Math.max(items, continued.items);
        FENCE_AT.lastIndex = prefix.end;
        fence = FENCE_AT.exec(text)?.[1];
      }
    }
    if (fence !== undefined && (fence[0] === '~' || !backtickInInfo(text, FENCE_AT.lastIndex))) {
      next = containedFenceEnd(text, next, fence, prefix.shape);
      ranges.push(at, Math.min(next, text.length));
    } else if (hasListItem(prefix.shape) && indentedText(text, prefix.end)) {
      next = indentedEnd(text, next);
      ranges.push(at, next);
    }
    blank = items > 0 && spacesOnly(text, at, lineEnd); // a linha que abre trecho nunca está em branco
    at = next;
  }
  return ranges;
}

/**
 * Abertura de bloco HTML do CommonMark que acaba numa linha (tipos 1 a 5), na posição (sticky), um grupo por tipo:
 * `<pre`, `<script`, `<style` ou `<textarea` seguidos de espaço, `>` ou fim de linha; `<!--`; `<?`; `<!` e letra;
 * `<![CDATA[`. O /i aceita também `<!x`, que o Redmine não abre (lado seguro).
 */
const HTML_BLOCK_START = / {0,3}<(?:(pre|script|style|textarea)(?=[ \t>]|$)|(!--)|(\?)|(![A-Z])|(!\[CDATA\[))/imy;
/** O fechamento de cada tipo do {@link HTML_BLOCK_START}, na ordem dos grupos: a linha que o contém acaba o bloco. */
const HTML_BLOCK_END = [/<\/(?:pre|script|style|textarea)>/gi, /-->/g, /\?>/g, />/g, /\]\]>/g];

/**
 * Recuo logo depois de bloco HTML do CommonMark (#419): os tipos 1 a 5 acabam na linha do fechamento, e a linha
 * seguinte com recuo de 4 colunas abre bloco indentado, sem precisar de linha em branco. Cada tipo guarda onde fecha
 * o bloco aberto; a busca roda uma vez por abertura e sempre para frente: linear. A abertura depois de prefixo de
 * contêiner também conta, e o bloco que o contêiner acaba antes do fechamento conta como aberto até ele (lado seguro).
 */
function htmlBlockRanges(text: string): number[] {
  const ranges: number[] = [];
  const close = HTML_BLOCK_END.map(() => -1); // onde fecha o bloco aberto de cada tipo; antes da linha, nenhum aberto
  let open = 0; // quantos tipos têm bloco aberto
  let closed = false; // um bloco acabou na linha anterior
  let nextLt = -1; // o próximo `<`: a linha sem ele não abre bloco
  for (let at = 0; at < text.length; ) {
    if (closed && indentedText(text, at)) {
      const end = indentedEnd(text, at);
      ranges.push(at, end);
      closed = false;
      at = end;
      continue;
    }
    const lineBreak = text.indexOf('\n', at);
    const lineEnd = lineBreak === -1 ? text.length : lineBreak;
    if (nextLt !== Infinity && nextLt < at) {
      nextLt = text.indexOf('<', at);
      nextLt = nextLt === -1 ? Infinity : nextLt;
    }
    if (nextLt < lineEnd) {
      HTML_BLOCK_START.lastIndex = containerPrefix(text, at).end;
      const start = HTML_BLOCK_START.exec(text);
      const type = start === null ? -1 : start.findIndex((group, i) => i > 0 && group !== undefined) - 1;
      const endPattern = HTML_BLOCK_END[type];
      if (start !== null && endPattern !== undefined && (close[type] ?? -1) < at) {
        open += (close[type] ?? -1) === -1 ? 1 : 0; // o fechamento antigo, pulado dentro do código, já foi contado
        endPattern.lastIndex = start.index;
        close[type] = endPattern.exec(text)?.index ?? Infinity;
      }
    }
    closed = false;
    for (let i = 0; open > 0 && i < close.length; i++) {
      const end = close[i] ?? -1;
      if (end >= at && end < lineEnd) {
        closed = true;
        close[i] = -1;
        open--;
      }
    }
    at = lineEnd + 1;
  }
  return ranges;
}

/** O bloco do Textile que começa em `at` não é comum: `#`, `*` ou `>` (o `plain` do `blocks` do redcloth3). */
function startsBlockMarker(text: string, at: number): boolean {
  return text[at] === '#' || text[at] === '*' || text[at] === '>';
}

/**
 * Código recuado do Textile (#419): no `blocks` do redcloth3, a linha recuada em 1 ou mais espaços depois de linha em
 * branco vira `<pre><code>` se o bloco não começa com `#`, `*` ou `>`, e o `hard_break` do Redmine junta a ela as
 * linhas seguintes sem recuo: o código vai até a linha sem recuo depois de linha em branco. Com `trustBlank` falso
 * (a leitura sem os controles), a linha só de espaço pode não ser vazia para o Redmine, que roda o `^ +$` antes de
 * apagá-los, e o bloco pode não ter começado: vale todo bloco. O 1º bloco do texto conta como comum (lado seguro),
 * e a 1ª linha com texto não abre código: o `strip!` do bloco tira o recuo dela. A linha sem `>` logo depois de uma
 * citação também abre bloco: o `block_textile_quotes` roda antes e fecha a citação com linha em branco. Depois de
 * citação e linha em branco, o bloco recuado é comum: começa com a quebra que sobra do `\n{2,}(?! )` que os separa.
 * A linha cujo `>` cai num trecho de `offtags` não é citação: o `rip_offtags` roda antes e a esconde.
 */
function textileIndentedRanges(text: string, trustBlank: boolean, offtags: readonly number[]): number[] {
  const ranges: number[] = [];
  let tag = 0; // o 1º trecho de `offtags` que não acaba antes da linha
  let plain = !startsBlockMarker(text, 0);
  let started = false; // já houve linha com texto
  let blank = false; // a linha anterior está em branco
  let quoted = false; // a linha anterior é de citação (`>` na coluna 0, o QUOTES_RE do redcloth3)
  let quoteGap = false; // a última linha com texto é de citação, e houve linha em branco depois
  let run = -1; // início do código aberto
  for (let at = 0; at < text.length; ) {
    const lineBreak = text.indexOf('\n', at);
    const lineEnd = lineBreak === -1 ? text.length : lineBreak;
    const lineBlank = spacesOnly(text, at, lineEnd);
    const indented = !lineBlank && (text[at] === ' ' || text[at] === '\t');
    if (blank && !lineBlank && !indented) {
      if (run !== -1) {
        ranges.push(run, at);
        run = -1;
      }
      if (started) {
        plain = !startsBlockMarker(text, at); // linha em branco e linha sem recuo: outro bloco
      }
    } else if (quoted && !lineBlank && !indented && text[at] !== '>') {
      plain = !startsBlockMarker(text, at); // a citação acabou: outro bloco
    } else if (quoteGap && indented && trustBlank) {
      plain = true; // 1ª linha do bloco: o `strip!` tira o recuo dela, e só a linha recuada seguinte abre código
    } else if (blank && indented && started && run === -1 && (plain || !trustBlank)) {
      run = at;
    }
    started ||= !lineBlank;
    quoteGap = lineBlank && (quoteGap || quoted);
    blank = lineBlank;
    while (tag < offtags.length && (offtags[tag + 1] ?? 0) <= at) {
      tag += 2;
    }
    quoted = text[at] === '>' && (offtags[tag] ?? Infinity) > at; // o `>` fora de OFFTAG
    at = lineEnd + 1;
  }
  if (run !== -1) {
    ranges.push(run, text.length);
  }
  return ranges;
}

/** Tag no `escape_html_tags` do Redmine: `<`, `/` opcional, nome que começa com `!` ou caractere de palavra ASCII, e tudo até `<`, `>` (incluído) ou a quebra. */
const HTML_TAG = /<\/?[!\w][^ >\t\f\r\n]*[^<>\n]*>?/g;

/**
 * Tags do Textile (#419): o `escape_html_tags` do Redmine passa o `htmlesc` em tudo entre o `<` e o `>`, até na tag
 * permitida, e a entidade dentro de `<span title="&lt;">` ou de `a <b &lt;c` aparece literal.
 */
function htmlTagRanges(text: string): number[] {
  const ranges: number[] = [];
  HTML_TAG.lastIndex = 0;
  for (let tag = HTML_TAG.exec(text); tag !== null; tag = HTML_TAG.exec(text)) {
    ranges.push(tag.index, HTML_TAG.lastIndex);
  }
  return ranges;
}

/** Uma leitura do texto sem alguns trechos e, para cada caractere que ficou, a posição dele no texto (#419). */
interface CharView {
  readonly view: string;
  readonly at: Uint32Array;
}

/**
 * `text` sem o que `pattern` (regex global) casa até `limit`, ou `undefined` se não casa nada. O `limit` corta a
 * busca no último fechamento possível: depois dele, cada `<!--` procuraria o `-->` até o fim (quadrático).
 */
function withoutMatches(text: string, pattern: RegExp, limit = text.length): CharView | undefined {
  const head = limit < text.length ? text.slice(0, limit) : text;
  pattern.lastIndex = 0;
  if (!pattern.test(head)) {
    return undefined;
  }
  const view = head.replace(pattern, '') + text.slice(head.length);
  const at = new Uint32Array(view.length);
  let kept = 0;
  let from = 0;
  pattern.lastIndex = 0;
  for (let gone = pattern.exec(head); gone !== null; gone = pattern.exec(head)) {
    for (let i = from; i < gone.index; i++) {
      at[kept++] = i;
    }
    from = gone.index + gone[0].length;
  }
  for (let i = from; i < text.length; i++) {
    at[kept++] = i;
  }
  return { view, at };
}

/** Leva os trechos de uma {@link CharView} de volta às posições do texto: o fim vai até o próximo caractere que ficou. */
function mapRanges(ranges: readonly number[], { at }: CharView, length: number): number[] {
  return ranges.map((pos) => at[pos] ?? length);
}

/** As passadas do Textile numa leitura (#413, #419); `trustBlank` vai para o {@link textileIndentedRanges}. */
function textileRanges(text: string, trustBlank: boolean): number[] {
  const offtags = unionRanges(offtagRanges(text), nestedOfftagRanges(text));
  const tags = unionRanges(offtags, htmlTagRanges(text));
  return unionRanges(unionRanges(codeRanges(text, false), tags), unionRanges(notextileRanges(text), textileIndentedRanges(text, trustBlank, offtags)));
}

/** As passadas do CommonMark numa leitura (#413, #419); `blockSpans` vai para o {@link codeRanges}. */
function commonMarkRanges(text: string, blockSpans: boolean): number[] {
  const blocks = unionRanges(quoteRanges(text), unionRanges(containerRanges(text), htmlBlockRanges(text)));
  return unionRanges(codeRanges(text, true, blockSpans), blocks);
}

/**
 * As passadas do Textile como o `blocks` do redcloth3 o vê (#419), nas posições de `textile`: sem os controles que o
 * `flush_left` apaga e, depois, sem os comentários HTML. Função à parte: os mapas morrem antes da leitura estrita.
 */
function flushedTextileRanges(textile: string): number[] {
  const filtered = withoutMatches(textile, TEXTILE_CONTROL);
  const flushed = filtered?.view ?? textile;
  let code = filtered === undefined ? [] : mapRanges(textileRanges(flushed, false), filtered, textile.length);
  const uncommented = withoutMatches(flushed, HTML_COMMENT, flushed.lastIndexOf('-->') + 3);
  if (uncommented !== undefined) {
    const ranges = mapRanges(textileRanges(uncommented.view, false), uncommented, flushed.length);
    code = unionRanges(code, filtered === undefined ? ranges : mapRanges(ranges, filtered, textile.length));
  }
  return code;
}

/** As passadas do CommonMark como o Redmine o lê (#419), nas posições do Textile: o CRLF vira LF, o CR solto some e LS e PS não quebram a linha. */
function strictCommonMarkRanges(raw: string, length: number): number[] {
  const strict = raw.replace(CRLF, '\n').replace(LINE_SEPARATOR, NOT_A_BREAK); // os índices do Textile, com o CR solto
  const kept = withoutMatches(strict, LONE_CR);
  return kept === undefined ? commonMarkRanges(strict, true) : mapRanges(commonMarkRanges(kept.view, true), kept, length);
}

/** União de duas listas de {@link codeRanges}: um merge, linear. */
function unionRanges(a: readonly number[], b: readonly number[]): number[] {
  const union: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const fromA = j >= b.length || (i < a.length && (a[i] ?? 0) <= (b[j] ?? 0));
    const start = (fromA ? a[i] : b[j]) ?? 0;
    const end = (fromA ? a[i + 1] : b[j + 1]) ?? 0;
    if (fromA) {
      i += 2;
    } else {
      j += 2;
    }
    const last = union.length - 1;
    if (union.length > 0 && start <= (union[last] ?? 0)) {
      union[last] = Math.max(union[last] ?? 0, end);
    } else {
      union.push(start, end);
    }
  }
  return union;
}

/**
 * {@link decodeEntities} só FORA de código: dentro dele o Redmine mostra a entidade literal (#373),
 * e um relato de XSS com `&lt;script&gt;` não pode chegar como `<script>`. Na descrição e nas notas,
 * que podem ser Textile ou Markdown: código é a UNIÃO das leituras (#404), e errar para "não
 * decodificar" é seguro (a entidade sai crua e a detecção dobrada da fence ainda a pega):
 * - Textile e CommonMark com as quebras do Redmine (CRLF e CR; o `@…@` do Textile atravessa LS e PS,
 *   o bloco indentado do CommonMark as trata como quebra; NEL, VT e FF não quebram linha);
 * - Textile sem os controles, que o `flush_left` do redcloth3 apaga logo depois de trocar CR e tab e de esvaziar a
 *   linha só de espaço, e sem os comentários HTML, que o `remove_html_comments` apaga depois: a linha do comentário
 *   fica vazia e abre o recuo seguinte (#419);
 * - CommonMark com as quebras que o bloco vai mostrar ({@link unifyBreaks}: o NEL antes da fence abre a linha dela);
 * - CommonMark como o Redmine o lê: o CR solto some, LS e PS não quebram a linha e o span de crases não atravessa
 *   parágrafo (#419).
 * Os delimitadores ficam no código:
 * - fence: até 3 espaços e 3+ crases ou tis; fecha na linha com o mesmo caractere, em quantidade ≥, e só espaço;
 *   com crase no info string, as crases são span (CommonMark), não fence;
 * - bloco indentado (só CommonMark): linha com texto recuada em 4 colunas (espaços ou tab), no início
 *   do valor ou depois de linha em branco, heading, linha de fence, `---` ou sublinhado setext, até a
 *   primeira linha não recuada e não em branco. A continuação recuada de item de lista também conta;
 * - `<pre` e `<code` (qualquer caixa, seguidos de espaço ou `>`) até `</pre>`/`</code>`;
 * - N crases fecham na próxima sequência de exatamente N; sem par, são literais;
 * - `@` com início ou não-alfanumérico antes e não-espaço depois, até o `@` da mesma linha com
 *   não-espaço antes e fim ou não-alfanumérico depois (`a@b.com` e `@ana e @bia` não são código). É
 *   sobremarcação: o Redmine 6.1.3 mostra a entidade do `@…@` decodificada (#419).
 * Somam-se passadas independentes, que só acrescentam trechos e não escondem a abertura de nada (#413):
 * - `<pre`, `<code`, `<kbd` e `<notextile` do Textile, em minúsculas e com `\b` depois do nome, até o
 *   fechamento da mesma tag, com a mesma caixa e procurado depois do primeiro `>`, e os trechos do
 *   aninhamento, como o `rip_offtags` os conta (#419): o redcloth3 escapa o conteúdo de todas as OFFTAGS;
 * - `==…==` do Textile: `==` no início da linha ou depois de espaço, seguido de algo que não `=`, até o
 *   próximo `==`, mesmo em outra linha;
 * - recuo do Textile: a linha recuada em 1 ou mais espaços depois de linha em branco, até o fim do bloco (#419);
 * - tags do Textile: de `<palavra` até o `>`, que o `escape_html_tags` escapa (#419);
 * - na citação do CommonMark, a linha com recuo de 4 colunas depois do `> `, e o bloco indentado logo
 *   depois da citação;
 * - nos contêineres do CommonMark, a fence depois de `>` ou de marcador de lista e o recuo de 4 colunas
 *   depois do marcador, também na linha de continuação do item (#419);
 * - o recuo de 4 colunas na linha seguinte ao fim de bloco HTML do CommonMark que acaba numa linha (`<pre>`,
 *   `<script>`, `<style>`, `<textarea>`, comentário, `<?`, `<!X`, CDATA), mesmo sem linha em branco (#419).
 * `bc.` e `pre.` não entram: o Textile do Redmine (redcloth3) não tem esses blocos e mostra a
 * entidade decodificada. Fence e tag sem fechamento vão até o fim do valor.
 *
 * @param raw - Descrição ou nota, crua, do Redmine.
 * @returns O texto com as quebras unificadas, as entidades decodificadas fora de código e o código igual.
 */
export function decodeEntitiesOutsideCode(raw: string): string {
  const textile = raw.replace(CR_BREAK, '\n');
  const commonMark = textile.replace(LINE_SEPARATOR, '\n');
  const text = unifyBreaks(commonMark); // as quebras que sobram trocam 1 por 1: os índices batem
  let code = unionRanges(textileRanges(textile, true), commonMarkRanges(commonMark, false));
  if (text !== commonMark) { // só com NEL, VT, FF ou FS/GS/RS: senão a leitura é a mesma
    code = unionRanges(code, commonMarkRanges(text, false));
  }
  code = unionRanges(code, flushedTextileRanges(textile));
  code = unionRanges(code, strictCommonMarkRanges(raw, textile.length));
  const chunks: string[] = [];
  let parts: string[] = []; // unidas por janela, como no decodeEntities: nada de uma string nova por trecho
  let cursor = 0; // início do trecho fora de código ainda não decodificado
  for (let i = 0; i < code.length; i += 2) {
    const start = code[i] ?? 0;
    const end = code[i + 1] ?? 0;
    parts.push(decodeEntities(text.slice(cursor, start)), text.slice(start, end));
    cursor = end;
    if (parts.length >= DECODE_WINDOW) {
      chunks.push(parts.join(''));
      parts = [];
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
 * linha vazia recebe o prefixo sem o espaço do fim (`'    > '` vira `'    >'`). O texto pode
 * ter qualquer fim de linha: o {@link fenceSection} unifica todos em `\n` antes de contar as
 * linhas ({@link unifyBreaks}, #372), então um CR solto não desalinha o prefixo.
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

/**
 * O que custa diferente de 1 caractere na citação: a quebra, em qualquer forma (grupo 1, ganha o
 * prefixo), e o que o {@link visibleControls} troca. A quebra vem antes: VT, CR e NEL também
 * casam o {@link HIDDEN}, mas o {@link fenceSection} os unifica antes de mostrar os controles.
 */
const QUOTE_COST = new RegExp(String.raw`(\n|${OTHER_EOL.source})|${HIDDEN.source}`, 'gu');

/** Primeiro caractere que não some no {@link quoteLines}: nem espaço (`trim`) nem quebra do {@link unifyBreaks}. */
const NOT_BLANK = /[^\s\u001C-\u001E\u0085]/g;

/** O texto só tem espaço e quebra: o vazio do {@link quoteLines}, que o `trim` do JS não dá (ele mantém NEL e FS/GS/RS). Varre sem copiar. */
export function isBlank(text: string): boolean {
  return blankFrom(text, 0);
}

/** O resto do texto, a partir de `from`, só tem espaço e quebra: nada visível ficou de fora. Varre sem copiar. */
function blankFrom(text: string, from: number): boolean {
  NOT_BLANK.lastIndex = from;
  return !NOT_BLANK.test(text);
}

/**
 * Recua o corte no meio da linha para não partir o par substituto nem deixar no fim o ZWJ, ou o
 * FE0E/FE0F do keycap, que só compõem com o caractere seguinte ({@link COMPOSES}). Sem esse
 * caractere, sairiam como `\u{…}` e a citação passaria do teto. Não recua antes de `from`.
 */
function backOffCut(text: string, cut: number, from: number): number {
  let end = cut;
  const high = text.charCodeAt(end - 1);
  if (end > from && high >= 0xd800 && high <= 0xdbff) {
    end--; // antes de `from`, o substituto solto já é token medido: não recua
  }
  for (;;) {
    const code = text.charCodeAt(end - 1);
    const keycap = (code === 0xfe0e || code === 0xfe0f) && /[#*0-9]/.test(text.charAt(end - 2));
    if (end <= from || (code !== 0x200d && !keycap)) {
      return end;
    }
    end--;
  }
}

/** Token só de espaço para o `trim` (o FEFF é o único que o {@link HIDDEN} casa): não torna a linha visível para o {@link quoteLines}. */
const BLANK_ONLY = /^[\s\u001C-\u001E\u0085]+$/;

/** Resultado do {@link fitQuoted} e do {@link fitBlock}. */
export interface QuoteFit {
  /** Prefixo do texto bruto a pôr no bloco, com as quebras como vieram; o próprio texto, se coube. */
  readonly text: string;
  /** Teto superior do que o bloco escreve desse prefixo, em unidades UTF-16: a citação do {@link quoteLines} (sem as linhas em branco do fim) ou o `fenceBlock` inteiro. */
  readonly size: number;
  /** Ficou de fora algo além de espaço e quebra (só eles no fim não contam como corte). */
  readonly truncated: boolean;
}

/**
 * Corta o texto para a citação caber em `max` caracteres no bloco (#369). Mede o que o
 * {@link fenceSection} escreve com o prefixo do {@link quoteLines}: `${indent}> ` em cada linha
 * (sem o espaço na linha vazia) e o glifo ou `\u{…}` de cada controle ({@link visibleControls}).
 * A neutralização nunca alonga o texto, então a medida é um teto superior. O `size` devolvido
 * para na última linha visível, porque o {@link quoteLines} descarta as em branco do fim.
 *
 * Onde corta: na última quebra que cabe, se o que aparece até ela é ao menos metade do teto;
 * senão no meio da linha, sem partir par substituto, `\u{…}` nem composição ({@link backOffCut}).
 * Quanto lê: no máximo `max + 1` caracteres, porque cada um custa ao menos 1 (o CRLF custa o
 * prefixo, que tem ao menos 2). Depois do corte, só VARRE o resto atrás de um caractere que não
 * seja espaço nem quebra ({@link blankFrom}). Assim o texto enorme nunca chega à dobra da fence.
 *
 * @param text - Texto bruto derivado do Redmine, com qualquer fim de linha.
 * @param indent - Recuo antes do sinal, o mesmo do {@link quoteLines} (ex.: `'    '`).
 * @param max - Teto da citação, em unidades UTF-16.
 */
export function fitQuoted(text: string, indent: string, max: number): QuoteFit {
  return fitLines(text, `${indent}> `, max);
}

/**
 * Corta o texto para o `fenceBlock` dele caber em `max` caracteres (#421): a medida do
 * {@link fitQuoted}, sem prefixo. Duas diferenças: a quebra custa 1, então o CRLF custa 1 para 2
 * unidades e a leitura vai até `2 * max + 1`; e as linhas em branco contam no `size`, porque o
 * bloco não as descarta. A regra da metade conta só o que aparece, como na citação: linhas em
 * branco antes da quebra não fazem o texto visível que cabe sumir. É o teto da
 * `get_attachment_text`, aplicado antes da fence.
 *
 * @param text - Texto bruto derivado do Redmine, com qualquer fim de linha.
 * @param max - Teto do bloco (sem as tags), em unidades UTF-16.
 */
export function fitBlock(text: string, max: number): QuoteFit {
  return fitLines(text, '', max);
}

/** Núcleo do {@link fitQuoted} e do {@link fitBlock}: `prefix` em cada linha, ou nenhum (`''`, o bloco sem citação). */
function fitLines(text: string, prefix: string, limit: number): QuoteFit {
  const max = typeof limit === 'number' && limit >= 0 ? Math.floor(limit) : 0; // NaN, ausente, negativo ou não número falha fechado; o infinito é sem teto
  if (text === '') {
    return { text, size: 0, truncated: false };
  }
  const bare = prefix.trimEnd(); // o da linha vazia
  const space = prefix.length - bare.length; // o espaço que a linha ganha no 1º caractere: 1 na citação, 0 no bloco
  const keepsBlank = prefix === ''; // o fenceBlock não descarta as linhas em branco do fim
  const head = text.slice(0, keepsBlank ? 2 * max + 1 : max + 1); // a quebra custa 1 + bare: sem prefixo, o CRLF custa 1 para 2 unidades
  let size = bare.length; // a 1ª linha, ainda vazia
  let lineEmpty = true;
  let lineVisible = false; // a linha tem algo além de espaço: o quoteLines a mantém
  let shown = 0; // até o fim da última linha visível: a citação do quoteLines e a regra da metade
  let pos = 0; // fim do trecho já medido
  let lastBreak = -1;
  let shownAtBreak = 0;
  let sizeAtBreak = 0; // tudo até a última quebra: o fenceBlock mantém as linhas em branco
  let nextVisible = -1; // próximo não branco do head a partir de pos; a busca só anda para frente
  const visibleIn = (from: number, to: number): boolean => {
    if (nextVisible < from) {
      NOT_BLANK.lastIndex = from;
      nextVisible = NOT_BLANK.exec(head)?.index ?? head.length;
    }
    return nextVisible < to;
  };
  // Estourou: candidato no meio da linha (`cut`, que escreve `cutSize` e mostra `cutShown`), ou a última quebra, se o que aparece até ela é metade do teto.
  const finish = (cut: number, cutSize: number, cutShown: number, atBreak: boolean): QuoteFit => {
    const useBreak = !atBreak && lastBreak !== -1 && 2 * shownAtBreak >= max;
    const end = useBreak ? lastBreak : cut;
    const blockSize = useBreak ? sizeAtBreak : cutSize;
    const quotedSize = useBreak ? shownAtBreak : cutShown;
    return { text: text.slice(0, end), size: keepsBlank ? blockSize : quotedSize, truncated: !blankFrom(text, end) };
  };
  QUOTE_COST.lastIndex = 0;
  for (;;) {
    const match = QUOTE_COST.exec(head);
    const at = match === null ? head.length : match.index;
    if (at > pos) { // trecho comum: 1 por unidade, mais o espaço do prefixo se ele abre a linha
      const run = at - pos + (lineEmpty ? space : 0);
      if (size + run > max) {
        const cut = backOffCut(head, Math.max(pos, pos + max - size - (lineEmpty ? space : 0)), pos);
        const cutSize = size + (cut > pos ? cut - pos + (lineEmpty ? space : 0) : 0);
        return finish(cut, cutSize, lineVisible || visibleIn(pos, cut) ? cutSize : shown, false);
      }
      size += run;
      lineEmpty = false;
      lineVisible ||= visibleIn(pos, at);
    }
    if (match === null) {
      return { text, size: keepsBlank || lineVisible ? size : shown, truncated: false };
    }
    if (lineVisible) {
      shown = size;
    }
    const isBreak = match[1] !== undefined;
    const cost = isBreak ? 1 + bare.length : visibleChar(match[0]).length + (lineEmpty ? space : 0); // a quebra: \n + prefixo sem o espaço
    if (size + cost > max) {
      return finish(at, size, shown, isBreak);
    }
    size += cost;
    if (isBreak) {
      lastBreak = at;
      shownAtBreak = shown;
      sizeAtBreak = size - cost;
      lineVisible = false;
    } else {
      lineVisible ||= !BLANK_ONLY.test(match[0]);
      if (lineVisible) {
        shown = size;
      }
    }
    lineEmpty = isBreak;
    pos = at + match[0].length;
  }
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
 * Os prefixos nossos (`> `) entram DEPOIS: no meio do texto, o `>` da citação cortaria a tag
 * partida entre duas linhas, que o leitor da citação vê unida. A troca não mexe em `\n`,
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
