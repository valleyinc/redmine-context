/**
 * Testes do `Breadcrumb` (M2-04) — primeiro componente compartilhado da
 * TUI (`components/`). Puramente apresentacional: recebe a pilha via prop
 * e renderiza o caminho "Início › Atalhos", sem depender do
 * `NavigationProvider`. Escrito ANTES da implementação (TDD).
 */
import { render } from 'ink-testing-library';
import { describe, expect, it } from 'vitest';

import { Breadcrumb, fitBreadcrumb } from '../../../../src/surfaces/tui/components/breadcrumb.js';
import { SCREENS } from '../../../../src/surfaces/tui/screen.js';
import { symbols } from '../../../../src/surfaces/tui/symbols.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { Catch } from '../catch-boundary.js';
import { renderAtWidth, stripAnsi } from '../render-at-width.js';

describe('TUI: Breadcrumb', () => {
  it('com pilha de 1 item, renderiza só o título da tela inicial (sem separador)', () => {
    const { lastFrame } = render(
      <ThemeProvider>
        <Breadcrumb stack={['welcome']} />
      </ThemeProvider>,
    );
    const frame = lastFrame();
    expect(frame).toContain(SCREENS.welcome.title);
    expect(frame).not.toContain(symbols.pointerSmall);
  });

  it('renderiza o caminho completo da pilha, separado pelo símbolo de navegação e na ordem correta', () => {
    const { lastFrame } = render(
      <ThemeProvider>
        <Breadcrumb stack={['welcome', 'about']} />
      </ThemeProvider>,
    );
    const frame = lastFrame() ?? '';
    expect(frame).toContain(SCREENS.welcome.title);
    expect(frame).toContain(SCREENS.about.title);
    expect(frame).toContain(symbols.pointerSmall);

    const welcomeIndex = frame.indexOf(SCREENS.welcome.title);
    const separatorIndex = frame.indexOf(symbols.pointerSmall);
    const aboutIndex = frame.indexOf(SCREENS.about.title);
    expect(welcomeIndex).toBeGreaterThanOrEqual(0);
    expect(welcomeIndex).toBeLessThan(separatorIndex);
    expect(separatorIndex).toBeLessThan(aboutIndex);
  });

  it('lança erro quando usado fora do ThemeProvider (consome tokens de cor)', () => {
    // Mesmo padrão de useNavigation()/useTheme(): o erro aparece no frame via
    // o ErrorBoundary interno do Ink, não escapa síncrono de render().
    const { lastFrame } = render(
      <Catch>
        <Breadcrumb stack={['welcome']} />
      </Catch>,
    );
    expect(lastFrame()).toContain('useTheme() usado fora de <ThemeProvider>.');
  });

  // #402: a 40 colunas o caminho quebrava em 2 linhas e cortava letras (`Iníci ›Minhas issue ›Detalhe da`).
  it.each([30, 40, 60])('%i colunas: ocupa 1 linha de texto, com o › entre os títulos', (width) => {
    const { lastFrame, cleanup } = renderAtWidth(
      <ThemeProvider>
        <Breadcrumb stack={['welcome', 'home', 'issue-detail']} />
      </ThemeProvider>,
      width - 2, // o harness não tem a moldura da aplicação (2 colunas)
    );
    const rendered = stripAnsi(lastFrame() ?? '').split('\n');
    expect(rendered).toHaveLength(3); // texto, borda inferior e margem: a conta do CONTENT_OVERHEAD_ROWS do detalhe
    expect(rendered[0]!.length).toBeLessThanOrEqual(width - 2);
    expect(rendered[0]!.split(symbols.pointerSmall)).toHaveLength(3);
    cleanup();
  });

  it('60 colunas: o caminho cabe e sai inteiro', () => {
    const { lastFrame, cleanup } = renderAtWidth(
      <ThemeProvider>
        <Breadcrumb stack={['welcome', 'home', 'issue-detail']} />
      </ThemeProvider>,
      58,
    );
    const sep = ` ${symbols.pointerSmall} `;
    expect(stripAnsi(lastFrame() ?? '')).toContain(['Início', 'Minhas issues', 'Detalhe da issue'].join(sep));
    cleanup();
  });
});

describe('TUI: fitBreadcrumb (#402)', () => {
  const SEP = ' › ';
  const TITLES = ['Início', 'Minhas issues', 'Detalhe da issue'];
  const fit = (titles: readonly string[], width: number, ellipsis = '…'): string[] => fitBreadcrumb(titles, width, ellipsis, SEP);

  it('devolve os títulos intactos quando cabem', () => {
    expect(fit(TITLES, 60)).toEqual(TITLES);
  });

  it('não repete o prefixo de grupo do título anterior (onboarding)', () => {
    const onboarding = ['Início', 'Onboarding › URL', 'Onboarding › Modo', 'Onboarding › Login'];
    expect(fit(onboarding, 100)).toEqual(['Início', 'Onboarding', 'URL', 'Modo', 'Login']);
  });

  it('colapsa os ancestrais mais antigos num único …, mantendo o pai e a tela atual', () => {
    expect(fit(TITLES, 36)).toEqual(['…', 'Minhas issues', 'Detalhe da issue']);
    expect(fit([...TITLES, 'Exportar'], 36)).toEqual(['…', 'Detalhe da issue', 'Exportar']);
  });

  it('o passo atual do onboarding nunca some (era `Onboarding ›...` em ASCII a 40)', () => {
    const fitted = fit(['Início', 'Onboarding › URL', 'Onboarding › Modo', 'Onboarding › Login'], 36, '...');
    expect(fitted.at(-1)).toBe('Login');
    expect(fitted.join(SEP).length).toBeLessThanOrEqual(36);
  });

  it('depois do colapso, corta o pai e só então a tela atual, no limite de palavra', () => {
    expect(fit(TITLES, 26)).toEqual(['…', 'Mi…', 'Detalhe da issue']);
    const fitted = fit(TITLES, 20);
    expect(fitted).toEqual(['…', 'M…', 'Detalhe da…']); // sem `Detalhe da i…` nem espaço antes da reticência
    expect(fitted.join(SEP).length).toBe(20);
  });

  it('com dois títulos não há o que colapsar: corta o anterior e depois o atual', () => {
    expect(fit(['Início', 'Atalhos'], 10)).toEqual(['I…', 'Atal…']);
  });

  it('fallback ASCII: desconta os 3 caracteres do ...', () => {
    const fitted = fit(TITLES, 36, '...');
    expect(fitted).toEqual(['...', 'Minhas...', 'Detalhe da issue']);
    expect(fitted.join(SEP).length).toBeLessThanOrEqual(36);
  });

  it('largura que nem os mínimos comportam: cada título vira só a reticência', () => {
    expect(fit(TITLES, 5)).toEqual(['…', '…', '…']);
  });
});
