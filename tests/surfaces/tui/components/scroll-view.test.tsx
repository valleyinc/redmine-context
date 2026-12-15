/**
 * Testes do `ScrollView` (#31) — viewport rolável genérico: janela de
 * `height` linhas sobre um array `lines` maior, navegável por `j`/`k`/setas
 * (1 linha) e PgUp/PgDn (uma janela), com um indicador de posição
 * discreto. Escrito ANTES da implementação (TDD).
 *
 * #399: o indicador fica DENTRO de `height` (a janela de texto tem `height - 1`
 * linhas quando rola). Os testes de rolagem usam `height` 4 para manter a
 * janela de 3 linhas que eles descrevem.
 *
 * As teclas passam por `press` (`../helpers/keys.ts`), que só devolve com o
 * React assentado: uma AUSÊNCIA de mudança lida logo depois já é definitiva
 * (#357).
 */
import { Text } from 'ink';
import { render } from 'ink-testing-library';
import { describe, expect, it, vi } from 'vitest';

import { ScrollView } from '../../../../src/surfaces/tui/components/scroll-view.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { ctrl, press } from '../helpers/keys.js';

/** Caractere ESC (0x1B) — prefixo das sequências CSI abaixo. */
const ESC = String.fromCharCode(0x1b);
const ARROW_UP = `${ESC}[A`;
const ARROW_DOWN = `${ESC}[B`;
const PAGE_UP = `${ESC}[5~`;
const PAGE_DOWN = `${ESC}[6~`;
/**
 * Ctrl+J no protocolo de teclado CSI-u (kitty, WezTerm, foot): `j` com o modificador Ctrl.
 * O byte clássico de Ctrl+J é o LF, que o Ink lê como Enter; neste protocolo chega `j` com `key.ctrl`.
 */
const CTRL_J_CSI_U = `${ESC}[106;5u`;

/** Gera `count` linhas de texto simples numeradas, já com `key` estável. */
function makeLines(count: number) {
  return Array.from({ length: count }, (_unused, index) => `linha-${index}`);
}

function renderScrollView(lines: string[], height: number) {
  return render(
    <ThemeProvider>
      <ScrollView lines={lines.map((text) => <Text key={text}>{text}</Text>)} height={height} />
    </ThemeProvider>,
  );
}

describe('TUI: ScrollView — janela inicial', () => {
  it('mostra só as primeiras `height` linhas quando o conteúdo é maior', () => {
    const { lastFrame } = renderScrollView(makeLines(10), 4);
    const frame = lastFrame() ?? '';
    expect(frame).toContain('linha-0');
    expect(frame).toContain('linha-1');
    expect(frame).toContain('linha-2');
    expect(frame).not.toContain('linha-3');
  });

  it('mostra todas as linhas e NÃO desenha indicador quando o conteúdo cabe na janela', () => {
    const { lastFrame } = renderScrollView(makeLines(2), 5);
    const frame = lastFrame() ?? '';
    expect(frame).toContain('linha-0');
    expect(frame).toContain('linha-1');
    expect(frame).not.toContain('/2');
  });

  it('desenha um indicador de posição discreto quando o conteúdo rola', () => {
    const { lastFrame } = renderScrollView(makeLines(10), 4);
    expect(lastFrame()).toContain('/10');
  });
});

describe('TUI: ScrollView — altura ocupada (#399)', () => {
  /** Linhas do frame. */
  function frameRows(frame: string | undefined): string[] {
    return (frame ?? '').split('\n');
  }

  it('com rolagem, ocupa exatamente `height` linhas e o indicador é a última', () => {
    const { lastFrame } = renderScrollView(makeLines(10), 4);
    const rows = frameRows(lastFrame());
    expect(rows).toHaveLength(4);
    expect(rows.at(-1)).toContain('1-3/10');
    expect(lastFrame()).not.toContain('linha-3');
  });

  it('sem rolagem, ocupa exatamente `height` linhas e não desenha indicador', () => {
    const { lastFrame } = renderScrollView(makeLines(2), 4);
    expect(frameRows(lastFrame())).toHaveLength(4);
    expect(lastFrame()).not.toContain('/2');
  });

  it('no fim, o indicador mostra a última janela e a altura não muda', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    for (let i = 0; i < 4; i += 1) await press(stdin, PAGE_DOWN);
    await vi.waitFor(() => expect(lastFrame()).toContain('8-10/10'));
    expect(frameRows(lastFrame())).toHaveLength(4);
  });

  it('com altura 1, não há espaço para o indicador: só a linha de texto', () => {
    const { lastFrame } = renderScrollView(makeLines(10), 1);
    expect(frameRows(lastFrame())).toEqual(['linha-0']);
  });
});

describe('TUI: ScrollView — rolagem linha a linha (j/k, setas)', () => {
  it('"j"/seta para baixo avança a janela em 1 linha', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    await press(stdin, ARROW_DOWN);
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      expect(frame).toContain('linha-1');
      expect(frame).toContain('linha-3');
      expect(frame).not.toContain('linha-0');
    });
  });

  it('Ctrl+J e Ctrl+K não rolam: só a letra solta é atalho (#407)', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    await press(stdin, CTRL_J_CSI_U);
    expect(lastFrame()).toContain('linha-0');
    await press(stdin, ARROW_DOWN);
    await vi.waitFor(() => expect(lastFrame()).not.toContain('linha-0'));
    await press(stdin, ctrl('k'));
    expect(lastFrame()).not.toContain('linha-0');
  });

  it('"k"/seta para cima retrocede a janela em 1 linha', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    await press(stdin, ARROW_DOWN);
    await press(stdin, ARROW_DOWN);
    // Janela em 2-4: "linha-2" sozinho já estava no frame inicial (0-2).
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      expect(frame).toContain('linha-4');
      expect(frame).not.toContain('linha-1');
    });
    await press(stdin, ARROW_UP);
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      expect(frame).toContain('linha-1');
      expect(frame).not.toContain('linha-4');
    });
  });
});

describe('TUI: ScrollView — paginação (PgUp/PgDn)', () => {
  it('PgDn avança uma janela (height - 1 linhas) de uma vez', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    await press(stdin, PAGE_DOWN);
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      expect(frame).toContain('linha-3');
      expect(frame).toContain('linha-5');
      expect(frame).not.toContain('linha-0');
    });
  });

  it('PgUp retrocede uma janela (height - 1 linhas) de uma vez', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    await press(stdin, PAGE_DOWN);
    await press(stdin, PAGE_DOWN);
    await vi.waitFor(() => expect(lastFrame() ?? '').toContain('linha-6'));
    await press(stdin, PAGE_UP);
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      expect(frame).toContain('linha-3');
      expect(frame).not.toContain('linha-9');
    });
  });
});

describe('TUI: ScrollView — limites (topo/fundo)', () => {
  it('não rola além do topo (k/seta para cima repetida no início não quebra nem passa de 0)', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    const before = lastFrame();
    await press(stdin, ARROW_UP);
    await press(stdin, ARROW_UP);
    await press(stdin, PAGE_UP);
    expect(lastFrame()).toBe(before);
  });

  it('não rola além do fundo (PgDn repetido no fim não quebra nem estoura o array)', async () => {
    const { lastFrame, stdin } = renderScrollView(makeLines(10), 4);
    await press(stdin, PAGE_DOWN);
    await press(stdin, PAGE_DOWN);
    await press(stdin, PAGE_DOWN);
    await press(stdin, PAGE_DOWN);
    await press(stdin, PAGE_DOWN);
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      expect(frame).toContain('linha-9');
    });
    const atBottom = lastFrame();
    await expect(press(stdin, PAGE_DOWN)).resolves.toBeUndefined();
    expect(lastFrame()).toBe(atBottom);
    expect(lastFrame() ?? '').toContain('8-10/10');
  });
});

describe('TUI: ScrollView — isActive', () => {
  it('com isActive=false, não captura teclado (janela não muda)', async () => {
    const { lastFrame, stdin } = render(
      <ThemeProvider>
        <ScrollView
          lines={makeLines(10).map((text) => <Text key={text}>{text}</Text>)}
          height={3}
          isActive={false}
        />
      </ThemeProvider>,
    );
    const before = lastFrame();
    // Lido logo após um `stdin.write` cru, o frame ainda era o anterior e o
    // teste passava ignorando `isActive`; `press` assenta antes de comparar.
    await press(stdin, ARROW_DOWN);
    expect(lastFrame()).toBe(before);
  });
});
