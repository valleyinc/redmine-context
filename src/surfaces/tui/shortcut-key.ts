/**
 * Atalho de letra solta só dispara sem modificador (#407, #402).
 *
 * O Ink entrega Ctrl+L e Alt+L com o MESMO `input` da letra solta (`'l'`),
 * marcando `key.ctrl` ou `key.meta`. Sem esta guarda, Ctrl+L (#407) e depois
 * Alt+L (#402) faziam logout sem confirmação na configuração, e Alt+Q fechava a
 * TUI. O Ink 6 também marca `key.meta` no Esc sozinho (`use-input.js`), então o
 * Esc não conta como modificador: ele continua voltando de tela.
 */
import type { Key } from 'ink';

/**
 * Diz se Ctrl ou Alt acompanham a tecla. O Esc sozinho não conta.
 *
 * @param key - Modificadores que o `useInput` do Ink entrega.
 * @returns `true` quando o atalho de letra solta NÃO deve disparar.
 * @example
 * useInput((input, key) => {
 *   if (hasModifier(key)) return;
 *   if (input === 'b') pop();
 * });
 */
export function hasModifier(key: Pick<Key, 'ctrl' | 'meta' | 'escape'>): boolean {
  return key.ctrl || (key.meta && !key.escape);
}
