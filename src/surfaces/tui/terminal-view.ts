/**
 * Cópia de um dado do Redmine com todo texto limpo para o terminal (#389).
 *
 * O Ink remove CSI, mas deixa passar OSC: um OSC 52 num assunto escreve na área de transferência
 * de quem abre a issue, e um OSC 8 forja um link. A limpeza percorre o dado inteiro, e não cada
 * `<Text>`: um campo novo na tela já chega limpo, sem depender de alguém lembrar do helper.
 *
 * Devolve uma CÓPIA de propósito. A issue crua continua na memória para o export, que tem de gerar
 * o mesmo bundle da CLI e do MCP, byte a byte.
 *
 * Multilinha só por CAMINHO, em {@link terminalIssue}: `issue.description` e `journal.notes`. Uma
 * chave chamada `description` noutro lugar (anexo, custom field, detail) segue numa linha só, porque
 * a tela a desenha numa linha. O custom field de texto longo também: a TUI só o mostra no histórico,
 * cortado em uma linha.
 *
 * Contrato do {@link terminalView}: string, número, booleano, `null`, `undefined`, array, objeto
 * literal e `Map`. Qualquer outra coisa (Set, Date, instância de classe, função) e ciclo lançam
 * `TypeError`, em vez de virar `{}` em silêncio.
 *
 * Limpa os VALORES, nunca as chaves (de `Map` e de objeto): chave é de consulta e a tela nunca a
 * desenha (#395). Limpar a chave quebraria a consulta pela chave crua (`lookups.status.get(id)`) e
 * podia juntar duas chaves numa só. Quem precisar exibir uma chave a passa pelo `terminalLine`.
 */
import { terminalLine, terminalLines, type Issue } from '../../index.js';

/**
 * Limpa cada string de `value` com o `terminalLine`, em qualquer profundidade.
 *
 * @param value - Dado vindo do Redmine (issue normalizada, lookups do histórico).
 * @param ancestors - Objetos no caminho até aqui; uso interno, detecta ciclo.
 * @returns Uma cópia do mesmo formato, com todo texto numa linha segura para o terminal.
 * @throws TypeError - Valor fora do contrato (ver o docblock do módulo) ou ciclo.
 * @example
 * terminalView({ subject: 'a\u001b]52;c;ZXZpbA==\u0007b' }); // { subject: 'ab' }
 */
export function terminalView<T>(value: T, ancestors: Set<object> = new Set()): T {
  if (typeof value === 'string') return terminalLine(value) as T;
  if (typeof value === 'function') throw new TypeError('terminalView: função fora do contrato');
  if (typeof value !== 'object' || value === null) return value;
  if (ancestors.has(value)) throw new TypeError('terminalView: ciclo no dado');

  ancestors.add(value);
  const copy = copyOf(value, ancestors);
  ancestors.delete(value); // o mesmo objeto em dois ramos não é ciclo
  return copy as T;
}

/** Copia um array, Map ou objeto literal limpando cada valor; lança para o resto. */
function copyOf(value: object, ancestors: Set<object>): unknown {
  if (Array.isArray(value)) {
    const list: unknown[] = [];
    for (const item of value) list.push(terminalView(item, ancestors));
    return list;
  }
  if (value instanceof Map) {
    const map = new Map<unknown, unknown>();
    for (const [key, item] of value) map.set(key, terminalView(item, ancestors));
    return map;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError(`terminalView: ${value.constructor.name} fora do contrato`);
  }
  const record = value as Record<string, unknown>;
  const object: Record<string, unknown> = {};
  for (const key in record) object[key] = terminalView(record[key], ancestors);
  return object;
}

/** Texto multilinha limpo linha a linha, com as quebras normalizadas para `\n`. */
function terminalText(text: string): string {
  return terminalLines(text).join('\n');
}

/**
 * A issue para a tela: {@link terminalView} e, por caminho, `description` e as `notes` de cada
 * journal limpas linha a linha, com as quebras preservadas.
 *
 * @param issue - Issue normalizada, crua (não é alterada).
 * @returns Cópia limpa para o terminal.
 * @example
 * terminalIssue(issue).description; // 'Passo 1\n\nPasso 2'
 */
export function terminalIssue(issue: Issue): Issue {
  const view = terminalView(issue);
  if (issue.description !== undefined) view.description = terminalText(issue.description);
  for (const [index, journal] of view.journals.entries()) {
    const notes = issue.journals[index]?.notes;
    if (notes !== undefined) journal.notes = terminalText(notes);
  }
  return view;
}
