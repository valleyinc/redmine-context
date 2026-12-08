/**
 * Testes do `ShortcutFooter` (#399): o rodapé de atalhos compartilhado pelas
 * telas. Cada par tecla + verbo é uma unidade; a linha só quebra ENTRE pares,
 * nunca deixa a tecla longe do verbo nem começa a linha seguinte com espaço.
 */
import { describe, expect, it } from 'vitest';

import { ShortcutFooter, shortcutFooterRows } from '../../../../src/surfaces/tui/components/shortcut-footer.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { renderAtWidth, stripAnsi } from '../render-at-width.js';

const PAIRS = [
  ['Enter', 'continua,'],
  ['?', 'atalhos,'],
  ['d', 'doctor,'],
  ['q', 'sai.'],
] as const;

function renderFooter(width: number) {
  return renderAtWidth(
    <ThemeProvider>
      <ShortcutFooter pairs={PAIRS} />
    </ThemeProvider>,
    width,
  );
}

/** Linhas não vazias do frame, sem ANSI. */
function footerLines(frame: string | undefined): string[] {
  return stripAnsi(frame ?? '').split('\n').filter((line) => line.trim() !== '');
}

describe('TUI: ShortcutFooter', () => {
  it('largo: os pares saem numa linha, separados por um espaço', () => {
    const { lastFrame, cleanup } = renderFooter(100);
    expect(footerLines(lastFrame())).toEqual(['Enter continua, ? atalhos, d doctor, q sai.']);
    cleanup();
  });

  it('estreito: quebra só entre pares, sem linha começando em espaço', () => {
    const { lastFrame, cleanup } = renderFooter(20);
    const rendered = footerLines(lastFrame());
    expect(rendered.length).toBeGreaterThan(1);
    for (const pair of ['Enter continua,', '? atalhos,', 'd doctor,', 'q sai.']) {
      expect(rendered.some((line) => line.includes(pair))).toBe(true);
    }
    for (const line of rendered) {
      expect(line).not.toMatch(/^ /);
      expect(line.length).toBeLessThanOrEqual(20);
    }
    cleanup();
  });

  it('a margem de cima é 1 por padrão e 0 quando pedido', () => {
    const spaced = renderFooter(100);
    expect(stripAnsi(spaced.lastFrame() ?? '').split('\n')[0]).toBe('');
    spaced.cleanup();
    const tight = renderAtWidth(
      <ThemeProvider>
        <ShortcutFooter pairs={PAIRS} marginTop={0} />
      </ThemeProvider>,
      100,
    );
    expect(stripAnsi(tight.lastFrame() ?? '').split('\n')[0]).toContain('Enter continua,');
    tight.cleanup();
  });
});

describe('TUI: shortcutFooterRows', () => {
  const DETAIL_PAIRS = [
    ['r', 'tenta de novo,'],
    ['Shift+E', 'exporta,'],
    ['Shift+T', 'jobs,'],
    ['b', 'volta.'],
  ] as const; // 56 colunas numa linha

  it('conta as linhas que o rodapé ocupa na largura dada', () => {
    expect(shortcutFooterRows(DETAIL_PAIRS, 56)).toBe(1);
    expect(shortcutFooterRows(DETAIL_PAIRS, 55)).toBe(2);
    expect(shortcutFooterRows(DETAIL_PAIRS, 46)).toBe(2);
    expect(shortcutFooterRows(DETAIL_PAIRS, 20)).toBe(4);
  });

  it.each([16, 20, 25, 30, 43, 44, 60])('%i colunas: bate com as linhas que o componente desenha', (width) => {
    const { lastFrame, cleanup } = renderFooter(width);
    expect(footerLines(lastFrame())).toHaveLength(shortcutFooterRows(PAIRS, width));
    cleanup();
  });
});
