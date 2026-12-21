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
  const TITLES = ['Início', 'Minhas issues', 'Detalhe da issue'];

  it('devolve os títulos intactos quando cabem', () => {
    expect(fitBreadcrumb(TITLES, 60, '…', 3)).toEqual(TITLES);
  });

  it('corta do título mais antigo para o atual, pelo fim de cada um', () => {
    // 6 + 13 + 16 + 2 separadores de 3 = 41; em 36 há 5 a cortar: 4 do primeiro (até o mínimo) e 1 do segundo.
    expect(fitBreadcrumb(TITLES, 36, '…', 3)).toEqual(['I…', 'Minhas issu…', 'Detalhe da issue']);
  });

  it('só encolhe o título atual quando os anteriores já estão no mínimo', () => {
    const fitted = fitBreadcrumb(TITLES, 23, '…', 3);
    expect(fitted).toEqual(['I…', 'M…', 'Detalhe da i…']);
    expect(fitted.join(' › ').length).toBe(23);
  });

  it('fallback ASCII: desconta os 3 caracteres do ...', () => {
    const fitted = fitBreadcrumb(TITLES, 36, '...', 3);
    expect(fitted).toEqual(['I...', 'Minhas...', 'Detalhe da issue']); // sem espaço antes da reticência
    expect(fitted.join(' > ').length).toBeLessThanOrEqual(36);
  });

  it('não deixa espaço antes da reticência', () => {
    expect(fitBreadcrumb(['Início', 'Detalhe da issue'], 17, '…', 3)).toEqual(['I…', 'Detalhe da…']);
  });

  it('largura que nem os mínimos comportam: cada título vira só a reticência', () => {
    expect(fitBreadcrumb(TITLES, 5, '…', 3)).toEqual(['…', '…', '…']);
  });
});
