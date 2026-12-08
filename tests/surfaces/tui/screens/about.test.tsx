/**
 * Testes da tela de atalhos (`?`): a lista ensina as teclas que a TUI aceita hoje (#392: exportar
 * e jobs pedem Shift+E e Shift+T; a letra solta não faz mais nada).
 */
import { render } from 'ink-testing-library';
import { describe, expect, it, vi } from 'vitest';

import { NavigationProvider, type NavigationValue } from '../../../../src/surfaces/tui/navigation.js';
import { AboutScreen } from '../../../../src/surfaces/tui/screens/about.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';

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
  it('lista Shift+E e Shift+T, sem o e/t soltos (#392)', () => {
    const { lastFrame } = render(
      <ThemeProvider>
        <NavigationProvider value={navMock()}>
          <AboutScreen />
        </NavigationProvider>
      </ThemeProvider>,
    );
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Shift+E');
    expect(frame).toContain('Shift+T');
    expect(frame).not.toMatch(/^\s*t\s+abre o painel de jobs/m);
  });
});
