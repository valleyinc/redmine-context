/**
 * Layout responsivo do onboarding (#409): as seis telas em 80 e 60 colunas sem
 * linha passando da largura, com os piores casos (URL comprida digitada + erro
 * de TLS; nome e login compridos no sucesso), e o rótulo antes do campo
 * (`❯ `, `❯ Usuário: `, `❯ api_key: `) sem perder o espaço quando o texto
 * digitado quebra de linha. Irmã de `./responsive-layout.test.tsx`, que cobre
 * as telas principais e já carrega mocks de hooks que o onboarding não usa.
 */
import { useEffect, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { glyphs } from '../../../src/surfaces/tui/glyphs.js';
import { resetTypingGuard } from '../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { NavigationProvider, useNavigationStack } from '../../../src/surfaces/tui/navigation.js';
import type { ScreenName } from '../../../src/surfaces/tui/screen.js';
import { OnboardingApiKeyScreen } from '../../../src/surfaces/tui/screens/onboarding/api-key.js';
import { OnboardingLoginScreen } from '../../../src/surfaces/tui/screens/onboarding/login.js';
import { OnboardingModeScreen } from '../../../src/surfaces/tui/screens/onboarding/mode.js';
import { OnboardingProvider, useOnboarding } from '../../../src/surfaces/tui/screens/onboarding/onboarding-context.js';
import { OnboardingSuccessScreen } from '../../../src/surfaces/tui/screens/onboarding/success.js';
import { OnboardingUrlScreen } from '../../../src/surfaces/tui/screens/onboarding/url.js';
import { OnboardingValidatingScreen } from '../../../src/surfaces/tui/screens/onboarding/validating.js';
import { symbols } from '../../../src/surfaces/tui/symbols.js';
import { ThemeProvider } from '../../../src/surfaces/tui/theme.js';
import { press, typeText } from './helpers/keys.js';
import { renderAtWidth, stripAnsi, visibleLineWidths } from './render-at-width.js';

const WIDTHS = [80, 60] as const;

const LONG_URL = 'http://redmine.uma-instancia-com-nome-de-dominio-muito-longo.prefeitura.example.gov.br/projetos/abc';
const LONG_USERNAME = 'usuario.com.login.bem.comprido.para.quebrar.a.linha.do.campo.de.texto';
const LONG_PASSWORD = 'senha-bem-comprida-'.repeat(5);
const LONG_API_KEY = 'a'.repeat(90);
const LONG_USER = { id: 1, login: 'usuario.com.login.bem.comprido.demais', name: 'Maria Aparecida dos Santos Albuquerque de Oliveira Figueiredo' };

/** Grava o usuário comprido no contexto ao montar, sem depender de um login real. */
function SetLongUser() {
  const { setUser } = useOnboarding();
  useEffect(() => {
    setUser(LONG_USER);
  }, []);
  return null;
}

/** Pilha real + providers do onboarding em volta de `screen`. */
function Harness({ start, screen }: { start: ScreenName; screen: ReactElement }) {
  const navigation = useNavigationStack(start);
  return (
    <ThemeProvider>
      <NavigationProvider value={navigation}>
        <OnboardingProvider>
          <SetLongUser />
          {screen}
        </OnboardingProvider>
      </NavigationProvider>
    </ThemeProvider>
  );
}

/** Assevera que NENHUMA linha visível (sem ANSI) do frame excede `width` colunas. */
function expectNoLineOverflow(frame: string | undefined, width: number): void {
  for (const lineWidth of visibleLineWidths(frame ?? '')) {
    expect(lineWidth).toBeLessThanOrEqual(width);
  }
}

/** Linha visível do frame que contém `marker`. */
function lineWith(frame: string | undefined, marker: string): string {
  return stripAnsi(frame ?? '').split('\n').find((line) => line.includes(marker)) ?? '';
}

afterEach(() => {
  resetTypingGuard();
  vi.unstubAllEnvs();
});

const SCREENS: Array<[string, ScreenName, ReactElement]> = [
  ['url', 'onboarding-url', <OnboardingUrlScreen />],
  ['mode', 'onboarding-mode', <OnboardingModeScreen />],
  ['login', 'onboarding-login', <OnboardingLoginScreen />],
  ['api-key', 'onboarding-api-key', <OnboardingApiKeyScreen />],
  ['validating', 'onboarding-validating', <OnboardingValidatingScreen />],
  ['success', 'onboarding-success', <OnboardingSuccessScreen />],
];

describe('Layout responsivo — onboarding', () => {
  for (const width of WIDTHS) {
    it.each(SCREENS)(`%s a ${width} colunas: nenhuma linha excede a largura`, (_name, start, screen) => {
      const { lastFrame, cleanup } = renderAtWidth(<Harness start={start} screen={screen} />, width);
      expectNoLineOverflow(lastFrame(), width);
      cleanup();
    });
  }

  it.each(WIDTHS)('sucesso a %i colunas com nome e login compridos: cabe e mostra tudo', async (width) => {
    const { lastFrame, cleanup } = renderAtWidth(
      <Harness start="onboarding-success" screen={<OnboardingSuccessScreen />} />,
      width,
    );
    await vi.waitFor(() => expect(lastFrame()).toContain(LONG_USER.login));
    expectNoLineOverflow(lastFrame(), width);
    cleanup();
  });

  it.each(WIDTHS)('URL comprida + erro de TLS a %i colunas: cabe e o ponteiro mantém o espaço', async (width) => {
    vi.stubEnv('REDMINE_INSECURE', ''); // com a variável no shell, o http:// seria aceito e o erro de TLS não sairia
    const { lastFrame, stdin, cleanup } = renderAtWidth(
      <Harness start="onboarding-url" screen={<OnboardingUrlScreen />} />,
      width,
    );
    await typeText(stdin, LONG_URL);
    await press(stdin, '\r');
    await vi.waitFor(() => expect(lastFrame()).toContain('TLS é obrigatório'));

    expectNoLineOverflow(lastFrame(), width);
    expect(lineWith(lastFrame(), symbols.pointer)).toContain(`${symbols.pointer} http://`);
    cleanup();
  });

  it.each(WIDTHS)('login a %i colunas: usuário e senha compridos não colam no rótulo', async (width) => {
    const { lastFrame, stdin, cleanup } = renderAtWidth(
      <Harness start="onboarding-login" screen={<OnboardingLoginScreen />} />,
      width,
    );
    await typeText(stdin, LONG_USERNAME);
    await vi.waitFor(() => expect(stripAnsi(lastFrame() ?? '')).toContain('usuario.com'));

    expectNoLineOverflow(lastFrame(), width);
    expect(lineWith(lastFrame(), 'Usuário:')).toContain(`${symbols.pointer} Usuário: usuario`);

    await press(stdin, '\t'); // Tab: vai para a senha
    await typeText(stdin, LONG_PASSWORD);
    await vi.waitFor(() => expect(lineWith(lastFrame(), 'Senha:')).toMatch(/Senha: \S/));

    expectNoLineOverflow(lastFrame(), width);
    expect(lineWith(lastFrame(), 'Senha:')).toContain(`${symbols.pointer} Senha: ${glyphs.maskBullet}`);
    expect(lastFrame()).not.toContain(LONG_PASSWORD); // continua mascarada
    cleanup();
  });

  it.each(WIDTHS)('api_key a %i colunas: chave comprida não cola no rótulo', async (width) => {
    const { lastFrame, stdin, cleanup } = renderAtWidth(
      <Harness start="onboarding-api-key" screen={<OnboardingApiKeyScreen />} />,
      width,
    );
    await typeText(stdin, LONG_API_KEY);
    await vi.waitFor(() => expect(lineWith(lastFrame(), 'api_key:')).not.toMatch(/api_key: *│/));

    expectNoLineOverflow(lastFrame(), width);
    expect(lineWith(lastFrame(), 'api_key:')).toMatch(new RegExp(`${symbols.pointer} api_key: \\S`));
    cleanup();
  });
});
