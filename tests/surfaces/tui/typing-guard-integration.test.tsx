/**
 * Teste de INTEGRAÇÃO da guarda de digitação (PR #198).
 *
 * A suíte existente cobre `useTypingGuard`/`isTyping` isoladamente
 * (`./hooks/use-typing-guard.test.tsx`) e o `TextInput` isoladamente, mas
 * NENHUM teste exercita o seam que o bug realmente atravessa: um `TextInput`
 * ativo dentro do `<App />` real + o `useInput` GLOBAL de `app.tsx` recebendo a
 * mesma tecla. O bug relatado (digitar `https://redmine.qualquer...` no
 * onboarding fechava a TUI) só é observável com os dois montados juntos — o
 * teste do hook sozinho passaria mesmo que `app.tsx` nunca chamasse
 * `isTyping()`.
 *
 * Caminho exercitado: welcome → Enter (sem `REDMINE_URL`) → tela de URL do
 * onboarding, que monta um `TextInput` real (`screens/onboarding/url.tsx`).
 *
 * Discriminante: se o `q` disparar o atalho global de sair, o Ink desmonta a
 * árvore e o frame PARA de refletir as teclas seguintes — o texto digitado
 * depois do `q` nunca aparece. Por isso cada caso digita ALGO APÓS o `q` e
 * exige que esse sufixo chegue ao campo.
 *
 * Antes de digitar, espera o campo ficar ativo (`isTyping()`): o frame sai no
 * render, mas o `useInput` do campo e a guarda só entram nos efeitos
 * pós-commit — sob carga, teclas escritas antes se perdiam (#350). Depois, uma
 * tecla por vez + `waitFor` do valor no frame entre elas (mesma razão
 * documentada em `./app.test.tsx`). Além disso,
 * uma string escrita de uma vez chegaria como um ÚNICO `input` (colagem), que
 * não é o caso testado aqui — o bug é a tecla ISOLADA.
 */
import { cleanup, render } from 'ink-testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { App } from '../../../src/surfaces/tui/app.js';
import { isTyping, resetTypingGuard } from '../../../src/surfaces/tui/hooks/use-typing-guard.js';

afterEach(() => {
  cleanup();
  resetTypingGuard();
  vi.unstubAllEnvs();
});

/** Enter (CR) — o `key.return` da welcome. */
const ENTER = '\r';

/** Placeholder do campo de URL; some do frame assim que o campo tem valor. */
const PLACEHOLDER = 'https://redmine.example';

/** Leva o `<App />` real da welcome até a tela de URL do onboarding. */
async function renderOnboardingUrl() {
  vi.stubEnv('REDMINE_URL', '');
  const instance = render(<App />);
  instance.stdin.write(ENTER);
  await vi.waitFor(() => {
    expect(instance.lastFrame()).toContain('URL do Redmine');
  });
  // O frame sai no render; o `useInput` do campo e a guarda só entram nos
  // efeitos pós-commit. Sob carga, teclas escritas nessa janela se perdem (#350).
  await vi.waitFor(() => expect(isTyping()).toBe(true));
  return instance;
}

/**
 * Digita `text` tecla a tecla, exigindo que o valor acumulado apareça no frame
 * antes da próxima — se a TUI tiver saído, o `waitFor` estoura aqui.
 */
async function type(
  instance: { stdin: { write: (data: string) => void }; lastFrame: () => string | undefined },
  text: string,
): Promise<void> {
  let typed = '';
  for (const char of text) {
    instance.stdin.write(char);
    typed += char;
    // Espera o texto chegar ao campo antes da próxima tecla (um intervalo fixo
    // falhava sob carga, #350). Sem o placeholder no frame, o texto achado é o
    // VALOR do campo: "redmine." também é substring do placeholder.
    await vi.waitFor(() => {
      const frame = instance.lastFrame();
      expect(frame).toContain(typed);
      expect(frame).not.toContain(PLACEHOLDER);
    });
  }
}

describe('guarda de digitação: TextInput ativo ↔ atalho global de sair (#198)', () => {
  // Caso esperado — a reprodução do bug relatado no changeset: o "q" de
  // "qualquer" no meio da URL da instância.
  it('digitar "q" na URL do onboarding não encerra a TUI e o texto segue entrando', async () => {
    const instance = await renderOnboardingUrl();

    await type(instance, 'redmine.qualquer');

    await vi.waitFor(() => expect(instance.lastFrame()).toContain('redmine.qualquer'));
    // Continua na mesma tela: o atalho global não agiu.
    expect(instance.lastFrame()).toContain('URL do Redmine');
  });

  // Edge: a guarda é um efeito de montagem do `TextInput`. Confirma que ela
  // está ligada na árvore de PRODUÇÃO (não só nos testes do hook), comparando
  // uma tela sem campo de texto com uma que tem.
  it('a guarda só fica ligada na tela que monta um campo de texto', async () => {
    vi.stubEnv('REDMINE_URL', '');
    const { lastFrame, stdin } = render(<App />);

    // Welcome não tem campo de texto — `q` ali continua sendo atalho.
    expect(isTyping()).toBe(false);

    stdin.write(ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain('URL do Redmine'));
    await vi.waitFor(() => expect(isTyping()).toBe(true));
  });

  // Failure case: teclas que são atalhos em OUTRAS telas (`q` sair, `b` voltar,
  // `d`/`c` na welcome, `t`/`f`/`r` na home, `j`/`k` de lista) têm que chegar
  // intactas ao campo — nenhuma pode ser interpretada como comando.
  it('teclas que são atalhos em outras telas são texto comum dentro do campo', async () => {
    const instance = await renderOnboardingUrl();

    await type(instance, 'qbdctrfjk');

    await vi.waitFor(() => expect(instance.lastFrame()).toContain('qbdctrfjk'));
    expect(instance.lastFrame()).toContain('URL do Redmine');
  });
});
