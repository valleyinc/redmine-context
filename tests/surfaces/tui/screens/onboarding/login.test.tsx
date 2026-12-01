/**
 * Testes da tela de onboarding "Login" (M2-05.1, issue #27) — usuário (eco
 * normal) e senha (mascarada com `•`, NUNCA ecoada em texto). Escrito ANTES
 * da implementação (TDD).
 *
 * O texto entra por `typeText` (espera um campo ativo) e Tab/Enter por
 * `press`, que só devolve com o React assentado (`../../helpers/keys.ts`,
 * #357).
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
import { Text } from 'ink';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetTypingGuard } from '../../../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { NavigationProvider, useNavigationStack } from '../../../../../src/surfaces/tui/navigation.js';
import { OnboardingProvider } from '../../../../../src/surfaces/tui/screens/onboarding/onboarding-context.js';
import { OnboardingLoginScreen } from '../../../../../src/surfaces/tui/screens/onboarding/login.js';
import { ThemeProvider } from '../../../../../src/surfaces/tui/theme.js';
import { press, typeText } from '../../helpers/keys.js';

/** Enter (retorno de carro). */
const ENTER = '\r';
/** Tab — alterna o campo focado (usuário <-> senha). */
const TAB = '\t';

/** Harness: monta a pilha real (para observar `push`) + contexto de onboarding com callback de login espionável. */
function LoginHarness({
  onLoginSubmit,
}: {
  onLoginSubmit?: (credentials: {
    username: string;
    password: string;
  }) => Promise<{ kind: 'network-error'; message: string }>;
}) {
  const navigation = useNavigationStack('onboarding-login');
  return (
    <ThemeProvider>
      <NavigationProvider value={navigation}>
        <OnboardingProvider
          callbacks={{
            onUrlSubmit: () => undefined,
            onModeSelect: () => undefined,
            onLoginSubmit:
              onLoginSubmit ?? (() => Promise.resolve({ kind: 'network-error', message: 'unused' })),
            onApiKeySubmit: () => Promise.resolve({ kind: 'network-error', message: 'unused' }),
          }}
        >
          <Text>stack:{navigation.stack.join('>')}</Text>
          <OnboardingLoginScreen />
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

describe('TUI: OnboardingLoginScreen', () => {
  it('usuário: eco normal — o valor digitado aparece no frame', async () => {
    const { lastFrame, stdin } = render(<LoginHarness />);
    await typeText(stdin, 'alice');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('alice');
    });
  });

  it('senha: mascarada — o valor digitado NUNCA aparece no frame, só o caractere de máscara', async () => {
    const { lastFrame, stdin } = render(<LoginHarness />);
    await typeText(stdin, 'alice');
    await vi.waitFor(() => expect(lastFrame()).toContain('alice'));
    await press(stdin, TAB);
    await vi.waitFor(() => expect(lastFrame()).toMatch(/[❯>] Senha/));
    await typeText(stdin, 'hunter2');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('•'.repeat('hunter2'.length));
    });
    expect(lastFrame()).not.toContain('hunter2');
  });

  it('Enter no campo de usuário move o foco para a senha, sem submeter o formulário', async () => {
    const onLoginSubmit = vi.fn();
    const { lastFrame, stdin } = render(<LoginHarness onLoginSubmit={onLoginSubmit} />);
    await typeText(stdin, 'alice');
    await vi.waitFor(() => expect(lastFrame()).toContain('alice'));
    await press(stdin, ENTER);
    // O foco foi para a senha: sem esta checagem, um Enter que não fizesse
    // NADA no campo de usuário também passava.
    expect(lastFrame()).toMatch(/[❯>] Senha/);
    expect(onLoginSubmit).not.toHaveBeenCalled();
  });

  it('Enter no campo de senha chama onLoginSubmit e navega para a validação (#28)', async () => {
    const onLoginSubmit = vi.fn(() => Promise.resolve({ kind: 'network-error' as const, message: 'unused' }));
    const { lastFrame, stdin } = render(<LoginHarness onLoginSubmit={onLoginSubmit} />);
    await typeText(stdin, 'alice');
    await vi.waitFor(() => expect(lastFrame()).toContain('alice'));
    await press(stdin, TAB);
    await vi.waitFor(() => expect(lastFrame()).toMatch(/[❯>] Senha/));
    await typeText(stdin, 'hunter2');
    await vi.waitFor(() => expect(lastFrame()).toContain('•'.repeat('hunter2'.length)));
    await press(stdin, ENTER);
    await vi.waitFor(() => {
      expect(onLoginSubmit).toHaveBeenCalledWith({ username: 'alice', password: 'hunter2' });
    });
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('stack:onboarding-login>onboarding-validating');
    });
  });
});
