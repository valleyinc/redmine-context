/**
 * Cópia de um dado do Redmine com todo texto limpo para o terminal (#389).
 *
 * O Ink remove CSI, mas deixa passar OSC: um OSC 52 num assunto escreve na área de transferência
 * de quem abre a issue, e um OSC 8 forja um link. A limpeza percorre o dado inteiro, e não cada
 * `<Text>`: um campo novo na tela já chega limpo, sem depender de alguém lembrar do helper.
 *
 * Devolve uma CÓPIA de propósito. A issue crua continua na memória para o export, que tem de gerar
 * o mesmo bundle da CLI e do MCP, byte a byte.
 */
import { terminalLine, terminalLines } from '../../index.js';

const MULTILINE_KEYS = new Set(['description', 'notes']); // texto livre: limpa linha a linha e mantém as quebras

/**
 * Limpa cada string de `value` (objeto, array, Map ou valor solto), em qualquer profundidade.
 *
 * @param value - Dado vindo do Redmine (issue normalizada, lookups do histórico).
 * @param key - Chave sob a qual o valor está; decide entre uma linha e multilinha.
 * @returns Uma cópia do mesmo formato, com o texto seguro para o terminal.
 * @example
 * terminalView({ subject: 'a\u001b]52;c;ZXZpbA==\u0007b' }); // { subject: 'ab' }
 */
export function terminalView<T>(value: T, key = ''): T {
  if (typeof value === 'string') {
    return (MULTILINE_KEYS.has(key) ? terminalLines(value).join('\n') : terminalLine(value)) as T;
  }
  if (Array.isArray(value)) return value.map((item: unknown) => terminalView(item, key)) as T;
  if (value instanceof Map) return new Map([...value].map(([k, v]: [unknown, unknown]) => [k, terminalView(v)])) as T;
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, terminalView(v, k)])) as T;
  }
  return value;
}
