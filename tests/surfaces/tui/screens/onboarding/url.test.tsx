/**
 * Testes da tela de onboarding "URL" (M2-05.1, issue #27) — valida só o
 * esquema ao confirmar (https:// obrigatório; http:// recusado com mensagem
 * acionável em `theme.danger`, salvo `REDMINE_INSECURE` já definida no
 * ambiente do processo, que aceita com aviso em `theme.warning`). A
 * validação real contra o core (URL bem formada, instância alcançável) é a
 * #28. Escrito ANTES da implementação (TDD).
 */
import { Text } from 'ink';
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

import { resetTypingGuard } from '../../../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { NavigationProvider, useNavigationStack } from '../../../../../src/surfaces/tui/navigation.js';
import { OnboardingProvider } from '../../../../../src/surfaces/tui/screens/onboarding/onboarding-context.js';
import { OnboardingUrlScreen, URL_PLACEHOLDER } from '../../../../../src/surfaces/tui/screens/onboarding/url.js';
import { ThemeProvider } from '../../../../../src/surfaces/tui/theme.js';
import { press, typeText } from '../../helpers/keys.js';

/** Enter (retorno de carro). */
const ENTER = '\r';

/**
 * Digita `text` no campo (`typeText` espera o campo ativo) e espera o VALOR
 * aparecer. Sem o placeholder no frame, o texto achado é o valor, não o
 * placeholder — que também começa com "https://redmine.".
 */
async function typeUrl(
  stdin: { write: (data: string) => void },
  lastFrame: () => string | undefined,
  text: string,
): Promise<void> {
  await typeText(stdin, text);
  await vi.waitFor(() => {
    expect(lastFrame()).toContain(text);
    expect(lastFrame()).not.toContain(URL_PLACEHOLDER);
  });
}

/** Harness: monta a pilha real (para observar `push`) + contexto de onboarding com callback espionável. */
function UrlHarness({ onUrlSubmit }: { onUrlSubmit?: (url: string) => void }) {
  const navigation = useNavigationStack('onboarding-url');
  return (
    <ThemeProvider>
      <NavigationProvider value={navigation}>
        <OnboardingProvider
          callbacks={{
            onUrlSubmit: onUrlSubmit ?? (() => undefined),
            onModeSelect: () => undefined,
            onLoginSubmit: () => Promise.resolve({ kind: 'network-error', message: 'unused' }),
            onApiKeySubmit: () => Promise.resolve({ kind: 'network-error', message: 'unused' }),
          }}
        >
          <Text>stack:{navigation.stack.join('>')}</Text>
          <OnboardingUrlScreen />
        </OnboardingProvider>
      </NavigationProvider>
    </ThemeProvider>
  );
}

// `typeText` espera `isTyping()`: um campo de um teste anterior deixaria a
// guarda ligada e a espera passaria sem o campo deste teste.
afterEach(() => {
  while (INSTANCES.length > 0) INSTANCES.pop()?.unmount();
  resetTypingGuard();
});

describe('TUI: OnboardingUrlScreen', () => {
  // Mesma convenção de restauração de `tests/surfaces/mcp/server.test.ts`.
  const prevInsecure = process.env.REDMINE_INSECURE;
  afterEach(() => {
    if (prevInsecure === undefined) {
      delete process.env.REDMINE_INSECURE;
    } else {
      process.env.REDMINE_INSECURE = prevInsecure;
    }
  });

  it('digitar aparece no campo (eco normal, sem máscara)', async () => {
    const { lastFrame, stdin } = render(<UrlHarness />);
    await typeUrl(stdin, lastFrame, 'https://redmine.acme');
  });

  it('https:// confirmado com Enter avança para a tela de modo e chama o callback', async () => {
    const onUrlSubmit = vi.fn();
    const { lastFrame, stdin } = render(<UrlHarness onUrlSubmit={onUrlSubmit} />);
    await typeUrl(stdin, lastFrame, 'https://redmine.acme');
    // `typeText` devolveu com o campo assentado: um Enter basta (o reenvio
    // do #186 cobria a janela antes da reassinatura do `useInput`).
    await press(stdin, ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain('stack:onboarding-url>onboarding-mode'));
    expect(onUrlSubmit).toHaveBeenCalledWith('https://redmine.acme');
    expect(onUrlSubmit).toHaveBeenCalledOnce();
  });

  it('http:// é recusado com mensagem acionável quando REDMINE_INSECURE não está definida', async () => {
    delete process.env.REDMINE_INSECURE;
    const { lastFrame, stdin } = render(<UrlHarness />);
    await typeUrl(stdin, lastFrame, 'http://redmine.example');
    await press(stdin, ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain('TLS é obrigatório'));
    expect(lastFrame()).toContain('stack:onboarding-url');
    expect(lastFrame()).not.toContain('onboarding-mode');
  });

  it('http:// é aceito com aviso quando REDMINE_INSECURE=1 no ambiente do processo', async () => {
    process.env.REDMINE_INSECURE = '1';
    const { lastFrame, stdin } = render(<UrlHarness />);
    await typeUrl(stdin, lastFrame, 'http://redmine.example');
    await press(stdin, ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain('stack:onboarding-url>onboarding-mode'));
    expect(lastFrame()).toContain('AVISO');
  });

  it('URL sem esquema é recusada com mensagem acionável (não avança)', async () => {
    const { lastFrame, stdin } = render(<UrlHarness />);
    await typeUrl(stdin, lastFrame, 'redmine.acme');
    await press(stdin, ENTER);
    // A mensagem inteira, não só "https://": qualquer dica com o esquema no
    // frame faria o teste passar sem o Enter ter sido tratado.
    await vi.waitFor(() => expect(lastFrame()).toContain('Informe uma URL começando com https://'));
    expect(lastFrame()).toContain('stack:onboarding-url');
    expect(lastFrame()).not.toContain('onboarding-mode');
  });
});
