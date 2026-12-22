/**
 * Testes do roteador da TUI (M2-01, evoluído em M2-04 para pilha +
 * breadcrumb + duplo Ctrl+C), escritos ANTES da implementação de cada
 * evolução (TDD): a tela inicial é a de boas-vindas e a navegação entre
 * telas troca o componente renderizado.
 *
 * Ink liga o listener de input (`useInput`) num `useEffect`. Depois de um
 * commit disparado por tecla, esses efeitos rodam fora do tick e o handler da
 * tela nova chega depois do frame dela. As teclas passam por `press`
 * (`./helpers/keys.ts`), que só devolve com a árvore assentada (#352).
 */
import { cleanup, render } from 'ink-testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TOOL_NAME, TOOL_VERSION } from '../../../src/index.js';
import { App, borderStyleFor } from '../../../src/surfaces/tui/app.js';
import { SCREENS } from '../../../src/surfaces/tui/screen.js';
import { symbols } from '../../../src/surfaces/tui/symbols.js';
import { MODIFIERS, press } from './helpers/keys.js';

// Reason (M2-12, #35): telas novas (doctor/config) mantêm um `setInterval`
// (checagem de conectividade) ou promises pendentes entre testes; sem
// desmontar cada instância do Ink explicitamente, o roteador de um teste
// pode ainda estar "vivo" quando o próximo `render(<App />)` roda,
// contaminando o frame observado. `ink-testing-library` não desmonta sozinho.
afterEach(cleanup);

/** Caractere ESC (0x1B) sozinho — tecla Esc (distinto de uma sequência CSI de seta). */
const ESC_KEY = String.fromCharCode(0x1b);
/** Ctrl+C (0x03). */
const CTRL_C = String.fromCharCode(0x03);

describe('TUI: roteador de telas', () => {
  it('renderiza a tela inicial (boas-vindas) com nome e versão do produto', () => {
    const { lastFrame } = render(<App />);
    const frame = lastFrame();
    expect(frame).toContain(TOOL_NAME);
    expect(frame).toContain(TOOL_VERSION);
    expect(frame).toContain('?');
  });

  it('navega para a tela de atalhos ao pressionar "?" e troca o componente', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, '?');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Atalhos');
    });
    expect(lastFrame()).not.toContain(TOOL_NAME);
  });

  it('volta para a tela de boas-vindas ao pressionar "b" na tela de atalhos', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, '?');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Atalhos');
    });
    await press(stdin, 'b');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain(TOOL_NAME);
    });
  });

  it('navega para o doctor ao pressionar "d" na tela de boas-vindas (M2-12, #35)', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, 'd');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain(SCREENS.doctor.title);
    });
  });

  it('navega para a configuração ao pressionar "c" na tela de boas-vindas (M2-12, #35)', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, 'c');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain(SCREENS.config.title);
    });
  });

  it('atalho global "q" encerra a TUI em qualquer tela', async () => {
    const { stdin } = render(<App />);
    await expect(press(stdin, 'q')).resolves.toBeUndefined();
  });

  it.each(MODIFIERS)('%s+Q não encerra: a TUI segue respondendo (#407, #402)', async (_name, modified) => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, modified('q'));
    await press(stdin, '?');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Atalhos');
    });
  });
});

describe('TUI: breadcrumb fixo reflete a pilha de navegação', () => {
  it('mostra o título da tela inicial na raiz da pilha', () => {
    const { lastFrame } = render(<App />);
    expect(lastFrame()).toContain(SCREENS.welcome.title);
  });

  it('ao navegar para "Atalhos" (?), o breadcrumb ganha o separador e o novo título', async () => {
    const { lastFrame, stdin } = render(<App />);
    expect(lastFrame()).not.toContain(symbols.pointerSmall);

    await press(stdin, '?');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain(symbols.pointerSmall);
    });
    expect(lastFrame()).toContain(SCREENS.about.title);
  });

  it('Esc desempilha (pop) e o breadcrumb volta a mostrar só a tela inicial', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, '?');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Atalhos');
    });
    expect(lastFrame()).toContain(symbols.pointerSmall);

    await press(stdin, ESC_KEY);
    await vi.waitFor(() => {
      expect(lastFrame()).toContain(TOOL_NAME);
    });
    expect(lastFrame()).not.toContain(symbols.pointerSmall);
  });
});

describe('TUI: duplo Ctrl+C para sair', () => {
  it('primeira pressão de Ctrl+C mostra o aviso "Ctrl+C de novo para sair" sem encerrar', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, CTRL_C);
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Ctrl+C de novo para sair');
    });
    // A tela atual segue visível — a primeira pressão não navega nem fecha o app.
    expect(lastFrame()).toContain(TOOL_NAME);
  });

  it('segunda pressão de Ctrl+C dentro da janela não lança erro (encerra o app)', async () => {
    const { lastFrame, stdin } = render(<App />);
    await press(stdin, CTRL_C);
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Ctrl+C de novo para sair');
    });
    await expect(press(stdin, CTRL_C)).resolves.toBeUndefined();
  });
});

describe('TUI: "/" reservado para a busca', () => {
  it('não navega nem quebra o app (nenhuma tela de busca ainda, M2-07)', async () => {
    const { lastFrame, stdin } = render(<App />);
    const before = lastFrame();
    await expect(press(stdin, '/')).resolves.toBeUndefined();
    expect(lastFrame()).toBe(before);
  });
});

describe('TUI: moldura no terminal legado (#84)', () => {
  // A borda `round` usa box-drawing Unicode; sem suporte, todo o resto da TUI
  // já degrada (spinner, setas, banner) e a moldura precisa acompanhar — senão
  // vira mojibake no cmd.exe/PowerShell antigo.
  it('usa round com Unicode e classic sem', () => {
    expect(borderStyleFor(true)).toBe('round');
    expect(borderStyleFor(false)).toBe('classic');
  });
});
