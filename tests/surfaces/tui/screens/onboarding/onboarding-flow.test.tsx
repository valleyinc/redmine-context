/**
 * Teste de integração do fluxo completo de onboarding (M2-05.1, issue #27)
 * via `<App/>`: Início → (Enter) → URL → (https, Enter) → Modo → (Enter) →
 * Login, e o caminho de volta — Esc desempilha em qualquer tela do fluxo
 * (mesmo mecanismo global já testado em `../../app.test.tsx`, M2-04).
 * Escrito ANTES da implementação (TDD).
 *
 * As teclas passam por `press`/`typeText` (`../../helpers/keys.ts`), que só
 * devolvem com o React assentado (#357). O breadcrumb lista a pilha INTEIRA,
 * sem repetir o grupo ("Início › Onboarding › URL › Modo › Login", #402): o
 * caminho até a tela de baixo está no frame antes do Esc. Por isso cada volta
 * exige também que o caminho até a tela de cima tenha SAÍDO do frame.
 */
import { render as inkRender } from 'ink-testing-library';

// Árvores montadas de testes anteriores continuam com useInput vivo e podem
// capturar teclas do teste corrente (flakiness em execução agrupada) — cada
// teste desmonta a sua no afterEach.
const INSTANCES: Array<{ unmount(): void }> = [];
function render(tree: Parameters<typeof inkRender>[0]): ReturnType<typeof inkRender> {
  const instance = inkRender(tree);
  INSTANCES.push(instance);
  return instance;
}
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TOOL_NAME } from '../../../../../src/index.js';
import { App } from '../../../../../src/surfaces/tui/app.js';
import { resetTypingGuard } from '../../../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { SCREENS } from '../../../../../src/surfaces/tui/screen.js';
import { symbols } from '../../../../../src/surfaces/tui/symbols.js';
import { URL_PLACEHOLDER } from '../../../../../src/surfaces/tui/screens/onboarding/url.js';
import { press, typeText } from '../../helpers/keys.js';

/** Caractere ESC (0x1B) sozinho — tecla Esc (distinto de uma sequência CSI de seta). */
const ESC_KEY = String.fromCharCode(0x1b);
/** Enter (retorno de carro). */
const ENTER = '\r';

// `typeText` espera `isTyping()`: um campo de um teste anterior deixaria a
// guarda ligada e a espera passaria sem o campo deste teste.
afterEach(() => {
  while (INSTANCES.length > 0) INSTANCES.pop()?.unmount();
  resetTypingGuard();
});

describe('TUI: fluxo de onboarding (Início → URL → Modo → Login)', () => {
  it('Enter em Início abre a tela de URL do onboarding', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, ENTER);
    await vi.waitFor(() => {
      expect(lastFrame()).toContain(SCREENS['onboarding-url'].title);
    });
  });

  it('percorre URL → Modo → Login e volta com Esc, tela a tela, até o Início', async () => {
    const path = (...titles: string[]): string => titles.join(` ${symbols.pointerSmall} `);
    const TO_URL = path(SCREENS.welcome.title, 'Onboarding', 'URL');
    const TO_MODE = path(SCREENS.welcome.title, 'Onboarding', 'URL', 'Modo');
    const TO_LOGIN = path(SCREENS.welcome.title, 'Onboarding', 'URL', 'Modo', 'Login');
    const { lastFrame, stdin } = render(<App />);

    await press(stdin, ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain(TO_URL));

    // Uma URL diferente do placeholder: antes era 'https://redmine.example',
    // IGUAL a ele, e a espera pelo texto passava antes de o valor entrar.
    await typeText(stdin, 'https://redmine.acme');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('https://redmine.acme');
      expect(lastFrame()).not.toContain(URL_PLACEHOLDER);
    });
    await press(stdin, ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain(TO_MODE));

    await press(stdin, ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain(TO_LOGIN));

    // Cada Esc tira a tela de cima do breadcrumb. Só `toContain` do caminho de
    // baixo passava com um Esc ignorado: ele já estava no frame.
    await press(stdin, ESC_KEY);
    await vi.waitFor(() => {
      expect(lastFrame()).not.toContain(TO_LOGIN);
      expect(lastFrame()).toContain(TO_MODE);
    });

    await press(stdin, ESC_KEY);
    await vi.waitFor(() => {
      expect(lastFrame()).not.toContain(TO_MODE);
      expect(lastFrame()).toContain(TO_URL);
    });

    await press(stdin, ESC_KEY);
    await vi.waitFor(() => expect(lastFrame()).toContain(TOOL_NAME));
    expect(lastFrame()).not.toContain(TO_URL);
  });
});
