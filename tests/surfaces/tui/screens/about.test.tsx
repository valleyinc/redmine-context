/**
 * Testes da tela de atalhos (`?`): a lista ensina as teclas que a TUI aceita hoje (#407: exportar
 * e jobs pedem Ctrl+O e Ctrl+T; a letra solta, minúscula ou maiúscula, não faz mais nada).
 *
 * #399: as teclas ficam numa coluna de 9 e a continuação de uma descrição longa
 * recua até a coluna da descrição.
 */
import { Box } from 'ink';
import { render } from 'ink-testing-library';
import { describe, expect, it, vi } from 'vitest';

import { Breadcrumb } from '../../../../src/surfaces/tui/components/breadcrumb.js';
import { TerminalHeightProvider } from '../../../../src/surfaces/tui/hooks/use-terminal-width.js';
import { NavigationProvider, type NavigationValue } from '../../../../src/surfaces/tui/navigation.js';
import { AboutScreen } from '../../../../src/surfaces/tui/screens/about.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { MODIFIERS, press } from '../helpers/keys.js';
import { renderAtWidth, stripAnsi } from '../render-at-width.js';

function navMock(): NavigationValue {
  return {
    stack: ['welcome', 'about'],
    current: 'about',
    push: vi.fn(),
    navigate: vi.fn(),
    pop: vi.fn(),
    replace: vi.fn(),
    resetTo: vi.fn(),
    popTo: vi.fn(),
  };
}

describe('TUI: AboutScreen', () => {
  it('lista Ctrl+O e Ctrl+T, sem Shift nem o e/t soltos (#392, #407)', () => {
    const { lastFrame } = render(
      <ThemeProvider>
        <NavigationProvider value={navMock()}>
          <AboutScreen />
        </NavigationProvider>
      </ThemeProvider>,
    );
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Ctrl+O');
    expect(frame).toContain('Ctrl+T');
    expect(frame).not.toContain('Shift');
    expect(frame).not.toMatch(/^\s*t\s+abre o painel de jobs/m);
  });
});

describe('TUI: AboutScreen — teclas em coluna (#399)', () => {
  const KEYS = ['?', 'd', 'c', 'a', 'Ctrl+O', 'Ctrl+T', 'b / Esc', 'q', 'Ctrl+C'];
  const DESCRIPTION_COLUMN = 10; // paddingX 1 + coluna de tecla 9

  function renderAbout(width: number) {
    return renderAtWidth(
      <ThemeProvider>
        <NavigationProvider value={navMock()}>
          <AboutScreen />
        </NavigationProvider>
      </ThemeProvider>,
      width,
    );
  }

  function rows(frame: string | undefined): string[] {
    return stripAnsi(frame ?? '').split('\n');
  }

  it('100 colunas: cada descrição começa na mesma coluna, depois da tecla', () => {
    const { lastFrame, cleanup } = renderAbout(100);
    const rendered = rows(lastFrame());
    for (const key of KEYS) {
      const line = rendered.find((row) => row.slice(1, DESCRIPTION_COLUMN).trimEnd() === key);
      expect(line, key).toBeDefined();
      expect(line![DESCRIPTION_COLUMN - 1]).toBe(' ');
      expect(line![DESCRIPTION_COLUMN]).toMatch(/\S/);
    }
    expect(rendered).toContain(' Ctrl+T   abre o painel de jobs (na home e no detalhe)');
    cleanup();
  });

  it('50 colunas: a continuação recua até a coluna da descrição', () => {
    const { lastFrame, cleanup } = renderAbout(50);
    const rendered = rows(lastFrame());
    const start = rendered.findIndex((row) => row.startsWith(' Ctrl+T '));
    expect(start).toBeGreaterThan(0);
    expect(rendered[start + 1]).toMatch(new RegExp(`^ {${DESCRIPTION_COLUMN}}\\S`));
    for (const row of rendered) expect(row.length).toBeLessThanOrEqual(50);
    cleanup();
  });

  it.each(Array.from({ length: 31 }, (_unused, index) => 30 + index))(
    '%i colunas: toda continuação começa exatamente na coluna da descrição',
    (width) => {
      const { lastFrame, cleanup } = renderAbout(width);
      const rendered = rows(lastFrame());
      const continuations = rendered.filter((row) => row.trim() !== '' && row.slice(0, DESCRIPTION_COLUMN).trim() === '');
      for (const row of continuations) expect(row, `${width}: "${row}"`).toMatch(new RegExp(`^ {${DESCRIPTION_COLUMN}}\\S`));
      for (const row of rendered) expect(row.length).toBeLessThanOrEqual(width);
      cleanup();
    },
  );

  it.each(MODIFIERS)('"b" volta e %s+B não (#407, #402)', async (_name, modified) => {
    const nav = navMock();
    const { stdin } = render(
      <ThemeProvider>
        <NavigationProvider value={nav}>
          <AboutScreen />
        </NavigationProvider>
      </ThemeProvider>,
    );
    await press(stdin, modified('b'));
    expect(nav.pop).not.toHaveBeenCalled();
    await press(stdin, 'b');
    expect(nav.pop).toHaveBeenCalledOnce();
  });

  it('rodapé "b volta."', () => {
    const { lastFrame, cleanup } = renderAbout(60);
    expect(rows(lastFrame()).map((row) => row.trim())).toContain('b volta.');
    cleanup();
  });
});

describe('TUI: AboutScreen — Ctrl+C e rodapé ancorado (#402, achados N2 e N3 da revisão da #407)', () => {
  const HEIGHT = 24;

  /** A tela como no app: moldura de altura cheia, breadcrumb e a tela crescendo no resto. */
  function renderFramedAbout(width: number) {
    return renderAtWidth(
      <ThemeProvider>
        <Box flexDirection="column" minHeight={HEIGHT - 2} borderStyle="single">
          <Breadcrumb stack={['welcome', 'about']} />
          <Box flexGrow={1} flexDirection="column">
            <TerminalHeightProvider height={HEIGHT - 2}>
              <NavigationProvider value={navMock()}>
                <AboutScreen />
              </NavigationProvider>
            </TerminalHeightProvider>
          </Box>
        </Box>
      </ThemeProvider>,
      width,
    );
  }

  it('lista o Ctrl+C logo depois do q, como o README ("Ctrl+C duas vezes sai")', () => {
    const { lastFrame, cleanup } = renderFramedAbout(100);
    const rendered = stripAnsi(lastFrame() ?? '').split('\n');
    const q = rendered.findIndex((row) => row.includes(' q ') && row.includes('sai da TUI'));
    expect(q).toBeGreaterThan(0);
    expect(rendered[q + 1]).toContain('Ctrl+C');
    expect(rendered[q + 1]).toContain('sai da TUI (duas vezes)'); // começa por verbo, como as outras (N2 do designer)
    cleanup();
  });

  it.each([40, 60, 100])('terminal de %i×24: o rodapé fica embaixo, sem linhas vazias depois dele, e cabe', (width) => {
    const { lastFrame, cleanup } = renderFramedAbout(width);
    const rendered = stripAnsi(lastFrame() ?? '').split('\n');
    expect(rendered.length).toBeLessThanOrEqual(HEIGHT); // a 40 não sobra folga: um atalho novo precisa caber (N3 do designer)
    expect(rendered.length).toBeGreaterThanOrEqual(HEIGHT - 2); // a moldura mínima do app (o minHeight do Yoga conta a borda)
    expect(rendered[rendered.length - 3]).toContain('b volta.'); // rodapé, paddingY da tela e a borda de baixo
    cleanup();
  });
});
