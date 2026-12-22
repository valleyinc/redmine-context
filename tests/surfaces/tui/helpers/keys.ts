/**
 * Teclado nos testes da TUI: espera o input ATIVO e só então escreve (#352).
 *
 * Helper de teste — NÃO é uma suíte (sem `.test.` no nome).
 *
 * O `useInput` do Ink (e a guarda de digitação, `useTypingGuard`) assinam o
 * stdin em efeitos PÓS-COMMIT. No primeiro render o React roda esses efeitos
 * de forma síncrona; num commit disparado por tecla ou por promise, eles ficam
 * para depois. O frame novo já está visível nessa janela, mas o handler novo
 * ainda não: uma tecla escrita ali se perde (campo recém-montado) ou cai no
 * handler velho (closure com o estado anterior). Sob carga a janela cresce e o
 * teste falha (#350). Esperar o frame não basta — ele sai antes dos efeitos.
 *
 * Portas: {@link press} (sequências de teclado), {@link typeText} (campo de
 * texto), {@link pressUntil} (commit vindo de promise), {@link ctrl} (byte de
 * Ctrl+letra), {@link alt} (ESC + letra) e {@link MODIFIERS} (os dois, para `it.each`).
 */
import { act } from 'react';
import { expect, vi } from 'vitest';

import { isTyping } from '../../../../src/surfaces/tui/hooks/use-typing-guard.js';

/** O que os harnesses expõem de stdin (ink-testing-library e `renderAtWidth`). */
export interface KeyboardStdin {
  write(data: string): void;
}

/**
 * Byte que o terminal manda para Ctrl+`letter` (Ctrl+O é 0x0f), o mesmo que o Ink
 * decodifica em `key.ctrl` com `input === letter`. Caps Lock não muda o byte.
 *
 * @param letter - Letra minúscula de `a` a `z`.
 * @returns O caractere de controle.
 * @example
 * await press(stdin, ctrl('o'));
 */
export function ctrl(letter: string): string {
  return String.fromCharCode(letter.charCodeAt(0) - 96);
}

/**
 * O que o terminal manda para Alt+`letter` (Option como Meta no macOS): ESC seguido da letra.
 * O Ink decodifica em `key.meta` com o MESMO `input` da letra solta (#402).
 *
 * @param letter - A tecla.
 * @returns ESC + `letter`.
 * @example
 * await press(stdin, alt('l')); // não pode fazer logout
 */
export function alt(letter: string): string {
  return `\u001B${letter}`;
}

/** Modificadores que anulam o atalho de letra solta, para `it.each`: `['Ctrl', ctrl]` e `['Alt', alt]` (#407, #402). */
export const MODIFIERS = [
  ['Ctrl', ctrl],
  ['Alt', alt],
] as const;

/**
 * Ctrl+J no protocolo de teclado CSI-u (kitty, WezTerm, foot): `j` com `key.ctrl`.
 * O byte clássico de Ctrl+J é o LF, que o Ink lê como Enter, então {@link ctrl} não serve.
 */
export const CTRL_J_CSI_U = '\u001B[106;5u';

/**
 * Escreve `keys` e espera o React assentar: render e efeitos pós-commit
 * (incluindo a reassinatura dos `useInput`) já rodaram quando a promise resolve.
 *
 * O `setImmediate` dentro do `act` deixa o Ink emitir um Esc isolado, que ele
 * segura um tick para distinguir de uma sequência de escape.
 *
 * @param stdin - Stdin do harness.
 * @param keys - Tecla(s); uma string de vários caracteres chega como colagem.
 * @returns Promise resolvida com a árvore assentada.
 * @example
 * await press(stdin, 'f');
 * await press(stdin, 'k'); // o seletor aberto pelo `f` já recebe o `k`
 */
export async function press(stdin: KeyboardStdin, keys: string): Promise<void> {
  // `act()` exige o ambiente marcado; ligado só durante a chamada, para não cobrar `act` do resto do teste.
  const env = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;
  try {
    await act(async () => {
      stdin.write(keys);
      await new Promise((resolve) => setImmediate(resolve));
    });
  } finally {
    env.IS_REACT_ACT_ENVIRONMENT = previous;
  }
}

/**
 * Espera um campo de texto ativo (`isTyping()`) e então digita `text`.
 *
 * Exige `resetTypingGuard()` no `afterEach` da suíte: um campo de um teste
 * anterior deixaria o contador ligado e a espera passaria sem campo nenhum.
 *
 * @param stdin - Stdin do harness.
 * @param text - Texto digitado (chega como uma colagem só).
 * @returns Promise resolvida com a árvore assentada.
 */
export async function typeText(stdin: KeyboardStdin, text: string): Promise<void> {
  await vi.waitFor(() => expect(isTyping()).toBe(true));
  await press(stdin, text);
}

/**
 * Reenvia `key` a cada poll até `done` parar de lançar.
 *
 * Para depois de um commit vindo de promise, quando o handler novo pode ainda
 * não estar assinado. Só serve para tecla que é no-op no estado anterior: um
 * reenvio extra não pode mudar o que `done` verifica.
 *
 * @param stdin - Stdin do harness.
 * @param key - Tecla reenviada.
 * @param done - Asserção da condição-alvo (lança enquanto não valer).
 * @returns Promise resolvida quando `done` passa.
 */
export async function pressUntil(stdin: KeyboardStdin, key: string, done: () => void): Promise<void> {
  await vi.waitFor(
    () => {
      try {
        done();
      } catch (error) {
        stdin.write(key);
        throw error;
      }
    },
    { timeout: 3000, interval: 40 },
  );
}
