/**
 * Texto externo (mensagem de erro, nome de anexo, aviso) numa linha segura para o terminal (#368).
 *
 * Fica fora das pastas restritas pela fronteira do ADR-005 e sai pelo index: TUI, CLI e o log
 * do MCP importam o mesmo helper. Não é o `oneLine`: no terminal `<` e `>` são só texto, e o
 * perigo são as sequências (OSC 52 escreve na área de transferência, OSC 8 forja link, CSI
 * apaga a linha) e os caracteres invisíveis (bidi, Unicode Tags).
 */

const FORMAT = /(?!\u200D)\p{Cf}/gu; // bidi, Tags, zero-width; sai primeiro e o ZWJ fica para o emoji
const STRING_SEQUENCE = /(?:\u001B[\]P^_X]|[\u0090\u0098\u009D-\u009F])(?:[^\u0007\u001B\u009C]|\u001B(?!\\))*(?:\u0007|\u001B\\|\u009C)?/g; // OSC, DCS, PM, APC, SOS
const CSI = /(?:\u001B\[|\u009B)[0-?]*[ -/]*[@-~]/g; // CSI inteira, de 7 e de 8 bits
const CONTROL = /\p{Cc}/gu; // o controle que sobrou (ESC solto, BEL, quebras) vira espaço
const SPACES = /\s+/g; // colapsa numa linha só
const BUNDLE_FORMAT = /(?![\u200D\uFE0E\uFE0F])[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu; // o conjunto do fence.ts, menos ZWJ e seletores de emoji
const BUNDLE_SEQUENCE = /(?:\u001B[\]P^_X]|[\u0090\u0098\u009D-\u009F])[^\u0007\u001B\u009C\n"\\]*(?:\u0007|\u001B\\|\u009C)?/g; // sem terminador, para no fim da linha, na aspa ou na barra do JSON
const BUNDLE_CSI = /(?:\u001B\[|\u009B)[0-?]*[ !#-/]*[@-[\]-~]/g; // a CSI, sem tomar a aspa nem a barra do JSON
const LOOSE_CONTROL = /(?![\n\t])\p{Cc}/gu; // controle solto, menos LF e tab, que são o layout do bundle
const LINE_BREAK = /\r\n|[\n\v\f\r\u0085\u2028\u2029]/; // quebras obrigatórias do UAX #14: CRLF, LF, VT, FF, CR, NEL, LS, PS

/**
 * Remove invisíveis e sequências de terminal, troca controle por espaço e colapsa os espaços.
 * Os invisíveis saem primeiro: entre o ESC e o resto, desmontariam a sequência e a deixariam visível.
 * A sequência vai do introdutor até BEL ou ST (um ESC dentro dela não a encerra); sem terminador, até o fim.
 *
 * @param text - Texto que pode vir de fora (servidor, nome de arquivo, mensagem de erro).
 * @returns Uma linha sem controle, pronta para o terminal.
 * @example
 * terminalLine('a\u001b]52;c;ZXZpbA==\u0007b.pdf'); // 'ab.pdf'
 */
export function terminalLine(text: string): string {
  return text
    .replace(FORMAT, '')
    .replace(STRING_SEQUENCE, '')
    .replace(CSI, '')
    .replace(CONTROL, ' ')
    .replace(SPACES, ' ')
    .trim();
}

/**
 * Texto multilinha (descrição, nota) em linhas seguras para o terminal (#389): corta nas quebras e
 * aplica {@link terminalLine} a cada linha. Toda quebra obrigatória do Unicode (UAX #14) vira linha
 * nova, inclusive o `\r` solto, o NEL e os separadores LS/PS: quem escreveu quis outra linha, e
 * trocá-las por espaço colaria os parágrafos. No terminal o `\r` cru volta à coluna 0 e embaralha
 * o texto. Corta antes de limpar: uma sequência partida entre duas linhas não fica ativa em nenhuma delas.
 *
 * @param text - Texto multilinha vindo do servidor.
 * @returns Uma entrada por linha, sem controle; as linhas vazias ficam (separam parágrafos).
 * @example
 * terminalLines('a\r\nb\u001b]52;c;ZXZpbA==\u0007'); // ['a', 'b']
 */
export function terminalLines(text: string): string[] {
  return text.split(LINE_BREAK).map(terminalLine);
}

/**
 * Bundle inteiro limpo para um TTY (#389): tira invisíveis e sequências de terminal como o
 * {@link terminalLine}, mas mantém LF, tab e espaços, que são o layout do Markdown e do JSON.
 * CRLF vira LF; o controle que sobra (ESC, C1, `\r` solto) vira espaço, então nada fica ativo.
 * A sequência sem terminador para no fim da linha, na aspa ou na barra: um `\u009D` cru no JSON não
 * esconde o resto do bundle nem come a estrutura ou um escape (`\"`, `\\`); só sai texto comum de
 * dentro da string, e o JSON segue válido. No MD o #372 já deixou toda sequência visível. O corpo é
 * uma classe simples: linear, sem pilha de backtracking em vários MiB.
 * A CLI só aplica no stdout de um TTY: em pipe e arquivo a saída segue byte a byte igual.
 *
 * @param text - Bundle (Markdown ou JSON) a caminho do terminal.
 * @returns O mesmo texto sem nada que o terminal interprete.
 * @example
 * terminalBundle('- a\u001b]52;c;ZXZpbA==\u0007b.pdf\n'); // '- ab.pdf\n'
 */
export function terminalBundle(text: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(BUNDLE_FORMAT, '')
    .replace(BUNDLE_SEQUENCE, '')
    .replace(BUNDLE_CSI, '')
    .replace(LOOSE_CONTROL, ' ');
}

/** Mensagem de um erro desconhecido ({@link terminalLine} sobre a message, ou String do valor). */
export function terminalMessage(cause: unknown): string {
  return terminalLine(cause instanceof Error ? cause.message : String(cause));
}
