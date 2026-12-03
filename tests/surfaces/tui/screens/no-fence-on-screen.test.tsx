/**
 * M7-08 (#215): a TUI nunca mostra a fence `<untrusted-content>` do bundle.
 *
 * A fence é marcação anti prompt-injection destinada ao LLM (ADR-006). Na
 * tela ela é ruído, e a largura que ela come quebra o layout em 60 colunas.
 * As duas telas que tocam no bundle:
 *
 * - busca da home: o hook entrega o Markdown (`content`, com fences) E os
 *   itens estruturados; a tela deve desenhar só os itens. O `content` aqui é o
 *   gerado pelo `buildSearchListMarkdown` real, não um texto à mão;
 * - exportação: grava o bundle real (`useExportBundle` sem mock) num diretório
 *   temporário; a tela mostra os caminhos gravados, nunca o conteúdo.
 *
 * Cada caso confere que a marcação EXISTE na fonte (o Markdown da busca, o
 * arquivo gravado) e não chega ao frame, em 60, 80 e 100 colunas.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/surfaces/tui/hooks/use-my-issues.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/surfaces/tui/hooks/use-my-issues.js')>();
  return { ...actual, useMyIssues: vi.fn() };
});

vi.mock('../../../../src/surfaces/tui/hooks/use-issue-search.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/surfaces/tui/hooks/use-issue-search.js')>();
  return { ...actual, useIssueSearch: vi.fn() };
});

vi.mock('../../../../src/surfaces/tui/screens/loaded-issue-context.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../src/surfaces/tui/screens/loaded-issue-context.js')>();
  return { ...actual, useLoadedIssue: vi.fn() };
});

import { buildSearchListMarkdown, type SearchListItem } from '../../../../src/bundle/index.js';
import type { Issue } from '../../../../src/index.js';
import { resetEscapeInterceptor } from '../../../../src/surfaces/tui/hooks/use-escape-interceptor.js';
import * as useIssueSearchModule from '../../../../src/surfaces/tui/hooks/use-issue-search.js';
import * as useMyIssuesModule from '../../../../src/surfaces/tui/hooks/use-my-issues.js';
import { resetTypingGuard } from '../../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { JobRegistryProvider } from '../../../../src/surfaces/tui/job-registry.js';
import { NavigationProvider, type NavigationValue } from '../../../../src/surfaces/tui/navigation.js';
import { ExportScreen } from '../../../../src/surfaces/tui/screens/export.js';
import { HomeSelectionProvider } from '../../../../src/surfaces/tui/screens/home-selection.js';
import { HomeScreen } from '../../../../src/surfaces/tui/screens/home.js';
import * as loadedIssueModule from '../../../../src/surfaces/tui/screens/loaded-issue-context.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { press } from '../helpers/keys.js';
import { renderAtWidth, stripAnsi, type RenderAtWidthResult } from '../render-at-width.js';

const FENCE = 'untrusted-content';
const WIDTHS = [60, 80, 100] as const;
const ENTER = '\r';
const ARROW_DOWN = `${String.fromCharCode(0x1b)}[B`;

const ITEMS: SearchListItem[] = [
  { id: 7, subject: 'Falha ao gerar boleto', status: 'Nova', assignee: 'Victor' },
  { id: 8, subject: 'Relatório lento', status: 'Em Andamento', assignee: 'Ana' },
];

const ISSUE: Issue = {
  id: 88,
  subject: 'Exportar bundle',
  description: 'Descrição vinda do Redmine, com texto livre.',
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

function navMock(stack: NavigationValue['stack']): NavigationValue {
  return {
    stack,
    current: stack[stack.length - 1]!,
    push: vi.fn(),
    navigate: vi.fn(),
    pop: vi.fn(),
    replace: vi.fn(),
    resetTo: vi.fn(),
    popTo: vi.fn(),
  };
}

let mounted: RenderAtWidthResult | undefined;
let tempDir: string | undefined;

afterEach(async () => {
  mounted?.unmount();
  mounted?.cleanup();
  mounted = undefined;
  resetTypingGuard();
  resetEscapeInterceptor();
  vi.restoreAllMocks();
  vi.mocked(useMyIssuesModule.useMyIssues).mockReset();
  vi.mocked(useIssueSearchModule.useIssueSearch).mockReset();
  vi.mocked(loadedIssueModule.useLoadedIssue).mockReset();
  if (tempDir !== undefined) await rm(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

describe('TUI: busca da home sem fence na tela (M7-08, #215)', () => {
  it.each(WIDTHS)('em %i colunas mostra os itens e nunca o markup do bundle', async (columns) => {
    const content = buildSearchListMarkdown(ITEMS, { query: 'boleto' });
    expect(content).toContain(FENCE); // a fonte TEM a marcação; a tela é que não pode mostrar
    vi.mocked(useMyIssuesModule.useMyIssues).mockReturnValue({ state: { status: 'loaded', issues: [] }, retry: vi.fn() });
    vi.mocked(useIssueSearchModule.useIssueSearch).mockReturnValue({
      state: { status: 'loaded', content, items: ITEMS, count: ITEMS.length, degraded: false, warnings: [] },
      clear: vi.fn(),
    });

    mounted = renderAtWidth(
      <ThemeProvider>
        <NavigationProvider value={navMock(['welcome', 'home'])}>
          <HomeSelectionProvider>
            <HomeScreen />
          </HomeSelectionProvider>
        </NavigationProvider>
      </ThemeProvider>,
      columns,
    );
    const { lastFrame, stdin } = mounted;
    await press(stdin, '/');
    await vi.waitFor(() => expect(lastFrame()).toContain('#8'));

    const frame = stripAnsi(lastFrame() ?? '');
    expect(frame).toContain('#7');
    expect(frame).toContain('Falha ao');
    expect(frame).not.toContain(FENCE);
    expect(frame).not.toContain('**#'); // nem o negrito do Markdown da lista
  });
});

describe('TUI: exportação sem fence na tela (M7-08, #215)', () => {
  it.each(WIDTHS)('em %i colunas mostra os caminhos gravados e nunca o conteúdo do bundle', async (columns) => {
    tempDir = await mkdtemp(join(tmpdir(), 'rc-215-'));
    vi.spyOn(process, 'cwd').mockReturnValue(tempDir); // destino inicial da tela
    vi.mocked(loadedIssueModule.useLoadedIssue).mockReturnValue({ issue: ISSUE, setIssue: vi.fn() });

    mounted = renderAtWidth(
      <ThemeProvider>
        <NavigationProvider value={navMock(['welcome', 'home', 'issue-detail', 'export'])}>
          <JobRegistryProvider>
            <ExportScreen />
          </JobRegistryProvider>
        </NavigationProvider>
      </ThemeProvider>,
      columns,
    );
    const { lastFrame, stdin } = mounted;
    await vi.waitFor(() => expect(lastFrame()).toContain('Issue #88'));
    expect(stripAnsi(lastFrame() ?? '')).not.toContain(FENCE);

    await press(stdin, ARROW_DOWN);
    await press(stdin, ARROW_DOWN); // "Ambos (.md + .json)"
    await press(stdin, ENTER);
    await vi.waitFor(() => expect(lastFrame()).toContain('Bundle gravado'));

    const markdown = await readFile(join(tempDir, '88.md'), 'utf8');
    expect(markdown).toContain(FENCE); // o arquivo TEM a marcação; a tela é que não pode mostrar
    await readFile(join(tempDir, '88.json'), 'utf8'); // o JSON também foi gravado

    const frame = stripAnsi(lastFrame() ?? '');
    expect(frame).not.toContain(FENCE);
    expect(frame).not.toContain('Descrição vinda do Redmine');
  });
});
