/**
 * Testes da tela de exportação do bundle (#33). Escrito ANTES da
 * implementação (TDD): `useExportBundle` (a gravação em si já é coberta por
 * `use-export-bundle.test.tsx`) e `useLoadedIssue` (o reuso da issue em
 * memória já é coberto por `loaded-issue-context.test.tsx`) são mockados
 * aqui — esta suíte cobre só a interação da tela (foco entre formato/destino,
 * confirmação, e a formatação dos 4 estados visuais).
 */
import { cleanup, render } from 'ink-testing-library';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/surfaces/tui/hooks/use-export-bundle.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../src/surfaces/tui/hooks/use-export-bundle.js')>();
  return { ...actual, useExportBundle: vi.fn() };
});

vi.mock('../../../../src/surfaces/tui/screens/loaded-issue-context.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../src/surfaces/tui/screens/loaded-issue-context.js')>();
  return { ...actual, useLoadedIssue: vi.fn() };
});

import type { Issue } from '../../../../src/index.js';
import * as useExportBundleModule from '../../../../src/surfaces/tui/hooks/use-export-bundle.js';
import { resetTypingGuard } from '../../../../src/surfaces/tui/hooks/use-typing-guard.js';
import type { ExportBundleState } from '../../../../src/surfaces/tui/hooks/use-export-bundle.js';
import { JobRegistryProvider } from '../../../../src/surfaces/tui/job-registry.js';
import { NavigationProvider, type NavigationValue } from '../../../../src/surfaces/tui/navigation.js';
import { ExportScreen } from '../../../../src/surfaces/tui/screens/export.js';
import * as loadedIssueModule from '../../../../src/surfaces/tui/screens/loaded-issue-context.js';
import { symbols } from '../../../../src/surfaces/tui/symbols.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { MODIFIERS, press, typeText } from '../helpers/keys.js';

/** Caractere Tab (0x09). */
const TAB = String.fromCharCode(0x09);
/** Enter (retorno de carro). */
const ENTER = '\r';

const ISSUE: Issue = {
  id: 88,
  subject: 'Exportar bundle',
  project: { id: 1, name: 'Projeto X' },
  tracker: { id: 1, name: 'Feature' },
  status: { id: 1, name: 'Nova' },
  priority: { id: 1, name: 'Normal' },
  author: { id: 1, name: 'Ana Autora' },
  created_on: '2024-01-01T10:00:00Z',
  updated_on: '2024-01-02T10:00:00Z',
  custom_fields: [],
  journals: [],
  attachments: [],
  relations: [],
  children: [],
};

function navMock(overrides: Partial<NavigationValue> = {}): NavigationValue {
  return {
    stack: ['welcome', 'home', 'issue-detail', 'export'],
    current: 'export',
    push: vi.fn(),
    navigate: vi.fn(),
    pop: vi.fn(),
    replace: vi.fn(),
    resetTo: vi.fn(),
    popTo: vi.fn(),
    ...overrides,
  };
}

function mockIssue(issue: Issue | undefined): void {
  vi.mocked(loadedIssueModule.useLoadedIssue).mockReturnValue({ issue, setIssue: vi.fn() });
}

function mockExportState(
  state: ExportBundleState,
  runExport: (format: string, destination: string) => Promise<void> = vi.fn(),
  reset: () => void = vi.fn(),
) {
  vi.mocked(useExportBundleModule.useExportBundle).mockReturnValue({
    state,
    runExport: runExport as never,
    reset,
  });
  return { runExport, reset };
}

function renderExport(nav: NavigationValue = navMock()) {
  const utils = render(
    <ThemeProvider>
      <NavigationProvider value={nav}>
        {/* #34: `ExportScreen` agora é o primeiro produtor real do registro
            de jobs (`../job-registry.js`) — a integração em si é coberta por
            `jobs-export-integration.test.tsx`; aqui só precisa de um
            provider real para a tela não quebrar. */}
        <JobRegistryProvider>
          <ExportScreen />
        </JobRegistryProvider>
      </NavigationProvider>
    </ThemeProvider>,
  );
  return { ...utils, nav };
}

afterEach(() => {
  // A guarda de digitação é um contador em nível de módulo: um campo montado
  // e não desmontado vazaria o estado para o próximo teste, suspendendo
  // atalhos que deveriam funcionar.
  resetTypingGuard();
  // Reason (M2-16, #39): a tela agora usa `useTerminalWidth()`, que assina o
  // `resize` do `process.stdout` real — sem desmontar cada instância do Ink,
  // o listener sobrevive entre testes e acumula (`MaxListenersExceededWarning`
  // no `process.stdout`, um `EventEmitter` global compartilhado por toda a
  // suíte). Mesmo padrão já usado em `home.test.tsx`/`app.test.tsx`.
  cleanup();
  vi.mocked(useExportBundleModule.useExportBundle).mockReset();
  vi.mocked(loadedIssueModule.useLoadedIssue).mockReset();
});

// O destino default renderizado é process.cwd(): em worktrees de nome longo,
// o truncamento responsivo (#39) corta o path no frame de 100 colunas e as
// asserções de caminho completo quebram. Um cwd curto e fixo torna o teste
// determinístico em qualquer diretório.
const SHORT_CWD = '/w';
beforeEach(() => {
  vi.spyOn(process, 'cwd').mockReturnValue(SHORT_CWD);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('TUI: ExportScreen — sem issue em memória', () => {
  it('mostra um aviso neutro em vez de quebrar', () => {
    mockIssue(undefined);
    mockExportState({ status: 'idle' });
    const { lastFrame } = renderExport();
    expect(lastFrame()).toContain('Nenhuma issue carregada');
  });
});

describe('TUI: ExportScreen — formulário (idle)', () => {
  it('mostra as 3 opções de formato e o destino com process.cwd() como valor inicial', () => {
    mockIssue(ISSUE);
    mockExportState({ status: 'idle' });
    const { lastFrame } = renderExport();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Markdown (.md)');
    expect(frame).toContain('JSON (.json)');
    expect(frame).toContain('Ambos (.md + .json)');
    expect(frame).toContain(process.cwd());
  });

  // Achado A1 do QA: o campo "Destino" e o atalho "b" convivem na mesma tela, e
  // o Ink entrega a tecla aos DOIS handlers. Sem a guarda de digitação, um
  // caminho como `~/backup/` ou `bundle.json` fechava a tela no meio da
  // digitação (ver ../../../src/surfaces/tui/hooks/use-typing-guard.ts).
  it('"b" digitado no campo Destino NÃO fecha a tela', async () => {
    mockIssue(ISSUE);
    mockExportState({ status: 'idle' });
    const nav = navMock();
    const { stdin, lastFrame } = renderExport(nav);

    // Tab move o foco para o destino. O ponteiro no frame sai antes de o campo
    // assinar o teclado; `typeText` espera o campo ativo (`isTyping()`).
    await press(stdin, TAB);
    await vi.waitFor(() => {
      const destinoLine = (lastFrame() ?? '').split('\n').find((line) => line.includes('Destino:'));
      expect(destinoLine).toContain(symbols.pointer);
    });

    // `b` SOZINHO: 'bu' de uma vez chegaria como colagem (input === 'bu') e o
    // atalho `input === 'b'` nunca dispararia, com ou sem a guarda.
    await typeText(stdin, 'b');
    await press(stdin, 'u');

    // As teclas chegaram ao campo, a tela continua de pé e nada navegou.
    await vi.waitFor(() => expect(lastFrame() ?? '').toContain(`${process.cwd()}bu`));
    expect(lastFrame() ?? '').toContain('Exportar bundle');
    expect(nav.pop).not.toHaveBeenCalled();
  });

  it('"j"/"k" navegam a lista de formato quando o campo de formato está focado', async () => {
    mockIssue(ISSUE);
    mockExportState({ status: 'idle' });
    const { lastFrame, stdin } = renderExport();

    await press(stdin, 'j');
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      const jsonLine = frame.split('\n').find((line) => line.includes('JSON (.json)'));
      expect(jsonLine).toContain(symbols.pointerSmall);
    });
  });

  it('Enter na lista de formato dispara runExport com o formato selecionado e o destino atual', async () => {
    mockIssue(ISSUE);
    const { runExport } = mockExportState({ status: 'idle' });
    const { lastFrame, stdin } = renderExport();

    await press(stdin, 'j'); // md -> json
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      const jsonLine = frame.split('\n').find((line) => line.includes('JSON (.json)'));
      expect(jsonLine).toContain(symbols.pointerSmall);
    });
    // `press` do `j` já devolveu com o `useInput` reassinado (`selectedIndex`
    // em 1); um tick de `setImmediate` não garantia isso sob carga (#352).
    await press(stdin, ENTER);

    await vi.waitFor(() => {
      expect(runExport).toHaveBeenCalledWith('json', process.cwd());
    });
  });

  it('Tab alterna para o campo de destino — digitar então edita o destino, não navega o formato', async () => {
    mockIssue(ISSUE);
    const { runExport } = mockExportState({ status: 'idle' });
    const { lastFrame, stdin } = renderExport();

    await press(stdin, TAB);
    await vi.waitFor(() => {
      const frame = lastFrame() ?? '';
      const destinoLine = frame.split('\n').find((line) => line.includes('Destino:'));
      expect(destinoLine).toContain(symbols.pointer);
    });
    await typeText(stdin, '/tmp/saida');

    await vi.waitFor(() => {
      expect(lastFrame()).toContain(`${process.cwd()}/tmp/saida`);
    });

    await press(stdin, ENTER);
    await vi.waitFor(() => {
      expect(runExport).toHaveBeenCalledWith('md', `${process.cwd()}/tmp/saida`);
    });
  });
});

describe('TUI: ExportScreen — progresso', () => {
  it('mostra o spinner existente durante a exportação', () => {
    mockIssue(ISSUE);
    mockExportState({ status: 'exporting' });
    const { lastFrame } = renderExport();
    expect(lastFrame()).toContain('Exportando');
  });

  it('"b" não volta durante a exportação (evita interromper a gravação)', async () => {
    mockIssue(ISSUE);
    mockExportState({ status: 'exporting' });
    const nav = navMock();
    const { stdin } = renderExport(nav);
    await press(stdin, 'b');
    expect(nav.pop).not.toHaveBeenCalled();
  });
});

describe('TUI: ExportScreen — sucesso', () => {
  it('mostra o(s) caminho(s) absoluto(s) gravado(s) e o hint de "b" para voltar', () => {
    mockIssue(ISSUE);
    mockExportState({
      status: 'success',
      files: [
        { format: 'md', path: '/tmp/saida/88.md' },
        { format: 'json', path: '/tmp/saida/88.json' },
      ],
    });
    const { lastFrame } = renderExport();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('/tmp/saida/88.md');
    expect(frame).toContain('/tmp/saida/88.json');
    expect(frame).toContain('b');
  });

  it('"b" volta ao detalhe (pop)', async () => {
    mockIssue(ISSUE);
    mockExportState({ status: 'success', files: [{ format: 'md', path: '/tmp/saida/88.md' }] });
    const nav = navMock();
    const { stdin } = renderExport(nav);
    await press(stdin, 'b');
    expect(nav.pop).toHaveBeenCalledOnce();
  });
});

describe('TUI: ExportScreen — erro de escrita', () => {
  it('mostra a mensagem em theme.danger e uma ação corretiva', () => {
    mockIssue(ISSUE);
    mockExportState({ status: 'error', message: 'EACCES: permission denied' });
    const { lastFrame } = renderExport();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('permission denied');
    expect(frame).toContain('permissão');
  });

  it('"r" chama reset() para tentar de novo', async () => {
    mockIssue(ISSUE);
    const { reset } = mockExportState({ status: 'error', message: 'ENOENT: no such file or directory' });
    const { stdin } = renderExport();
    await press(stdin, 'r');
    expect(reset).toHaveBeenCalledOnce();
  });

  it.each(MODIFIERS)('%s com R não tenta de novo e com B não volta (#407, #402)', async (_name, modified) => {
    mockIssue(ISSUE);
    const { reset } = mockExportState({ status: 'error', message: 'ENOENT: no such file or directory' });
    const nav = navMock();
    const { stdin } = renderExport(nav);
    await press(stdin, modified('r'));
    await press(stdin, modified('b'));
    expect(reset).not.toHaveBeenCalled();
    expect(nav.pop).not.toHaveBeenCalled();
  });
});
