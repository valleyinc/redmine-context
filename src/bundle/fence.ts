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
/** Linha depois da qual o recuo abre bloco (CommonMark): em branco, heading ATX, linha de fence ou `---`/`***`/`___`. */
const INDENTED_AFTER = /^(?:[ \t]*| {0,3}(?:#{1,6}(?:[ \t].*)?|`{3,}.*|~{3,}.*|(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,}))$/my;
/** Primeira linha que não continua o bloco indentado: nem recuada em 4 colunas, nem em branco. */
const INDENTED_CLOSE = /^(?! {0,3}\t| {4}|[ \t]*$)/gm;
/** CRLF e CR: as quebras que o Redmine vê (o redcloth3 normaliza as duas; LS e PS ele não quebra). */
const CR_BREAK = /\r\n?/g;
/** LS e PS: o `^` com `m` já os vê como quebra; sem trocar, o recuo volta ao `\n` anterior (quadrático). */
const LINE_SEPARATOR = /[\u2028\u2029]/g;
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
 * Trechos de código de uma leitura do texto, como `[início, fim, …]` em ordem e sem sobreposição.
 * Uma varredura: um `@` sem par marca a linha inteira, e a crase sem par é sabida pela última
 * sequência de cada tamanho. Com `indented`, vale o bloco indentado do CommonMark.
 */
function codeRanges(text: string, indented: boolean): number[] {
  const ranges: number[] = [];
  let lastRunAt: Map<number, number> | undefined;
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
      ranges.push(at, end);
      CODE_START.lastIndex = end;
    }
  }
  return ranges;
}

/** Tag cujo conteúdo o redcloth3 escapa (OFFTAGS), como no `OFFTAG_MATCH`: minúsculas e `\b` depois do nome (`<kbd/>`, `<pre-x>`). */
const OFFTAG = /<(pre|code|kbd|notextile)\b/g;
const OFFTAG_CLOSE = { pre: /<\/pre\s*>/g, code: /<\/code\s*>/g, kbd: /<\/kbd\s*>/g, notextile: /<\/notextile\s*>/g } as const; // sem /i, ao contrário do HTML_CODE_CLOSE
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
  for (;;) {
    let i = end;
    while (i - end < 3 && text[i] === ' ') {
      i++;
    }
    if (text[i] !== '>') {
      return end;
    }
    end = text[i + 1] === ' ' ? i + 2 : i + 1;
  }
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
 * - CommonMark com as quebras que o bloco vai mostrar ({@link unifyBreaks}: o NEL antes da fence abre a linha dela).
 * Os delimitadores ficam no código:
 * - fence: até 3 espaços e 3+ crases ou tis; fecha na linha com o mesmo caractere, em quantidade ≥, e só espaço;
 *   com crase no info string, as crases são span (CommonMark), não fence;
 * - bloco indentado (só CommonMark): linha com texto recuada em 4 colunas (espaços ou tab), no início
 *   do valor ou depois de linha em branco, heading, linha de fence ou `---`, até a primeira linha não
 *   recuada e não em branco. A continuação recuada de item de lista também conta;
 * - `<pre` e `<code` (qualquer caixa, seguidos de espaço ou `>`) até `</pre>`/`</code>`;
 * - N crases fecham na próxima sequência de exatamente N; sem par, são literais;
 * - `@` com início ou não-alfanumérico antes e não-espaço depois, até o `@` da mesma linha com
 *   não-espaço antes e fim ou não-alfanumérico depois (`a@b.com` e `@ana e @bia` não são código).
 * Somam-se passadas independentes, que só acrescentam trechos e não escondem a abertura de nada (#413):
 * - `<pre`, `<code`, `<kbd` e `<notextile` do Textile, em minúsculas e com `\b` depois do nome, até o
 *   fechamento da mesma tag, com a mesma caixa e procurado depois do primeiro `>`: o redcloth3 escapa o
 *   conteúdo de todas as OFFTAGS;
 * - `==…==` do Textile: `==` no início da linha ou depois de espaço, seguido de algo que não `=`, até o
 *   próximo `==`, mesmo em outra linha;
 * - na citação do CommonMark, a linha com recuo de 4 colunas depois do `> `, e o bloco indentado logo
 *   depois da citação.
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
  const scanned = unionRanges(unionRanges(codeRanges(textile, false), codeRanges(commonMark, true)), codeRanges(text, true));
  const added = unionRanges(unionRanges(offtagRanges(textile), notextileRanges(textile)), unionRanges(quoteRanges(commonMark), quoteRanges(text)));
  const code = unionRanges(scanned, added);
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
