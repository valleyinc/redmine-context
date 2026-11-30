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
 * Três portas, uma por situação:
 *
 * - {@link press}: escreve dentro de `act()`, que só devolve depois de o React
 *   assentar (render + efeitos). A tecla seguinte encontra os handlers já
 *   reassinados. Cobre toda sequência dirigida pelo teclado.
 * - {@link typeText}: campo de texto. Espera `isTyping()` (o campo ativou a
 *   guarda no mesmo flush em que assinou o `useInput`) e então escreve.
 * - {@link pressUntil}: commit vindo de PROMISE (não de tecla) que ninguém
 *   assentou. Reenvia a tecla a cada poll até a condição valer — só para tecla
 *   que é no-op no estado anterior (reenviar não pode mudar o resultado).
 */
import { act } from 'react';
import { expect, vi } from 'vitest';

import { isTyping } from '../../../../src/surfaces/tui/hooks/use-typing-guard.js';

/** O que os harnesses expõem de stdin (ink-testing-library e `renderAtWidth`). */
export interface KeyboardStdin {
  write(data: string): void;
}

/** `act()` exige o ambiente marcado; ligado só durante a chamada, para não cobrar `act` do resto do teste. */
type ActEnvironment = typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean | undefined };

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
  const env = globalThis as ActEnvironment;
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
