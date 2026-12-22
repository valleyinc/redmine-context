/**
 * Lista da home dentro da moldura real (#402, achado M1 da revisão da #407).
 *
 * As suítes de layout renderizam a tela sozinha na largura do terminal, mas a
 * tela recebe a largura CHEIA e desconta a moldura por conta própria. A lista
 * não descontava: a 40 colunas cada item passava 2 colunas, quebrava numa linha
 * extra e o frame saía com 38 linhas num terminal de 24. Aqui a tela roda como
 * no app: moldura com borda, `Breadcrumb` real e `TerminalHeightProvider` com a
 * altura já sem a moldura.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../src/surfaces/tui/hooks/use-my-issues.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../src/surfaces/tui/hooks/use-my-issues.js')>();
  return { ...actual, useMyIssues: vi.fn() };
});

vi.mock('../../../src/surfaces/tui/hooks/use-issue-search.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../src/surfaces/tui/hooks/use-issue-search.js')>();
  return { ...actual, useIssueSearch: vi.fn() };
});

vi.mock('../../../src/surfaces/tui/hooks/use-status-options.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../src/surfaces/tui/hooks/use-status-options.js')>();
  return { ...actual, useStatusOptions: vi.fn() };
});

import { Box } from 'ink';

import type { SearchListItem } from '../../../src/index.js';
import { Breadcrumb } from '../../../src/surfaces/tui/components/breadcrumb.js';
import * as useIssueSearchModule from '../../../src/surfaces/tui/hooks/use-issue-search.js';
import type { IssueSearchState } from '../../../src/surfaces/tui/hooks/use-issue-search.js';
import * as useMyIssuesModule from '../../../src/surfaces/tui/hooks/use-my-issues.js';
import type { MyIssue } from '../../../src/surfaces/tui/hooks/use-my-issues.js';
import * as useStatusOptionsModule from '../../../src/surfaces/tui/hooks/use-status-options.js';
import { TerminalHeightProvider } from '../../../src/surfaces/tui/hooks/use-terminal-width.js';
import { resetTypingGuard } from '../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { NavigationProvider, type NavigationValue } from '../../../src/surfaces/tui/navigation.js';
import { fitRow, HomeScreen, searchAssigneeMax } from '../../../src/surfaces/tui/screens/home.js';
import { HomeSelectionProvider } from '../../../src/surfaces/tui/screens/home-selection.js';
import { ThemeProvider } from '../../../src/surfaces/tui/theme.js';
import { press } from './helpers/keys.js';
import { renderAtWidth, stripAnsi } from './render-at-width.js';

const HEIGHT = 24;
const LONG_STATUS = 'Aguardando validação do cliente';
const LONG_SUBJECT = 'Corrigir o comportamento do fluxo de reautenticação quando o token expira';
const STATUS_OPTIONS = [
  { value: 'all', label: 'Todas' },
  { value: 'open', label: 'Abertas' },
  { value: 'closed', label: 'Fechadas' },
] as const;

/** 12 issues com id de 5 dígitos, assunto longo e status curto, médio e longo. */
const ISSUES: MyIssue[] = Array.from({ length: 12 }, (_unused, index) => ({
  id: 71200 + index,
  subject: `${LONG_SUBJECT} ${index + 1}`,
  statusName: ['Nova', 'Em andamento', LONG_STATUS][index % 3]!,
}));

const RESULTS: SearchListItem[] = ISSUES.slice(0, 6).map((issue) => ({
  id: issue.id,
  subject: issue.subject,
  status: issue.statusName,
  assignee: 'Maria Aparecida dos Santos Albuquerque',
}));

function navMock(): NavigationValue {
  return {
    stack: ['welcome', 'home'],
    current: 'home',
    push: vi.fn(),
    navigate: vi.fn(),
    pop: vi.fn(),
    replace: vi.fn(),
    resetTo: vi.fn(),
    popTo: vi.fn(),
  };
}

function lines(frame: string | undefined): string[] {
  return stripAnsi(frame ?? '').split('\n');
}

/** A home como no app: moldura com borda, breadcrumb real e a altura sem a moldura. */
function renderFramedHome(width: number, search: IssueSearchState = { status: 'idle' }, issues: MyIssue[] = ISSUES) {
  vi.mocked(useMyIssuesModule.useMyIssues).mockReturnValue({ state: { status: 'loaded', issues }, retry: vi.fn() });
  vi.mocked(useIssueSearchModule.useIssueSearch).mockReturnValue({ state: search, clear: vi.fn() });
  vi.mocked(useStatusOptionsModule.useStatusOptions).mockReturnValue(STATUS_OPTIONS);
  return renderAtWidth(
    <ThemeProvider>
      <Box flexDirection="column" minHeight={HEIGHT} borderStyle="single">
        <Breadcrumb stack={['welcome', 'home']} />
        <TerminalHeightProvider height={HEIGHT - 2}>
          <NavigationProvider value={navMock()}>
            <HomeSelectionProvider>
              <HomeScreen />
            </HomeSelectionProvider>
          </NavigationProvider>
        </TerminalHeightProvider>
      </Box>
    </ThemeProvider>,
    width,
  );
}

/** Cada item visível ocupa 1 linha: a linha do `#id` fecha o `[status]`. */
function expectOneLinePerItem(frame: string | undefined, ids: readonly number[]): void {
  const rendered = lines(frame);
  const rows = rendered.filter((line) => ids.some((id) => line.includes(`#${id} `)));
  expect(rows.length).toBeGreaterThan(0);
  for (const row of rows) expect(row).toMatch(/\]/);
}

afterEach(() => {
  resetTypingGuard();
  vi.mocked(useMyIssuesModule.useMyIssues).mockReset();
  vi.mocked(useIssueSearchModule.useIssueSearch).mockReset();
  vi.mocked(useStatusOptionsModule.useStatusOptions).mockReset();
});

describe('#402 (M1) — lista da home na moldura', () => {
  it.each([40, 50, 60, 80, 100])('terminal de %i×24: 1 linha por item, nada passa da largura nem da altura', (width) => {
    const { lastFrame, cleanup } = renderFramedHome(width);
    const rendered = lines(lastFrame());
    expect(rendered.length).toBeLessThanOrEqual(HEIGHT);
    for (const line of rendered) expect(line.length).toBeLessThanOrEqual(width);
    expectOneLinePerItem(lastFrame(), ISSUES.map((issue) => issue.id));
    expect(stripAnsi(lastFrame() ?? '').replace(/\s+/g, ' ')).toContain('Esc volta.');
    cleanup();
  });

  it.each([40, 80])('terminal de %i×24 com 30 issues: a janela rola e o contador "1-N de 30" também cabe', (width) => {
    const many = Array.from({ length: 30 }, (_unused, index) => ({ ...ISSUES[index % 12]!, id: 71200 + index }));
    const { lastFrame, cleanup } = renderFramedHome(width, { status: 'idle' }, many);
    const rendered = lines(lastFrame());
    expect(rendered.length).toBeLessThanOrEqual(HEIGHT);
    for (const line of rendered) expect(line.length).toBeLessThanOrEqual(width);
    expect(stripAnsi(lastFrame() ?? '')).toMatch(/1-\d+ de 30/);
    expect(stripAnsi(lastFrame() ?? '').replace(/\s+/g, ' ')).toContain('Esc volta.');
    cleanup();
  });

  it('40 colunas: abaixo do piso do assunto, o status longo é cortado no limite de palavra', () => {
    const { lastFrame, cleanup } = renderFramedHome(40);
    const frame = stripAnsi(lastFrame() ?? '');
    expect(frame).not.toContain(LONG_STATUS);
    expect(frame).toContain('[Aguardando…]');
    cleanup();
  });

  it.each([40, 60, 80])('terminal de %i×24, resultados da busca com responsável longo: 1 linha por resultado', async (width) => {
    const { lastFrame, stdin, cleanup } = renderFramedHome(width, { status: 'loaded', content: '', items: RESULTS, count: RESULTS.length, degraded: false, warnings: [] });
    await press(stdin, '/');
    await vi.waitFor(() => expect(stripAnsi(lastFrame() ?? '')).toContain('Buscar: '));
    const rendered = lines(lastFrame());
    expect(rendered.length).toBeLessThanOrEqual(HEIGHT);
    for (const line of rendered) expect(line.length).toBeLessThanOrEqual(width);
    expectOneLinePerItem(lastFrame(), RESULTS.map((item) => item.id));
    const assignees = new Set(
      lines(lastFrame())
        .filter((line) => RESULTS.some((item) => line.includes(`#${item.id} `)))
        .map((line) => line.slice(line.lastIndexOf(']') + 1).replace(/│/g, '').trim()),
    );
    expect(assignees.size).toBe(1); // o mesmo corte (ou nenhum) em todas as linhas
    cleanup();
  });
});

describe('#402 (M1) — fitRow', () => {
  // Largura cheia do terminal; fora do assunto e do status: moldura 2, paddingX 2, ponteiro 2, "#id " e " []".
  it('cabe tudo: o assunto fica com o que sobra e o status sai inteiro', () => {
    expect(fitRow(80, 71200, 'Nova')).toEqual({ subject: 80 - 16 - 4, status: 'Nova', assignee: '' });
  });

  it('abaixo do piso do assunto (8), o status cede no limite de palavra', () => {
    expect(fitRow(40, 71200, LONG_STATUS)).toEqual({ subject: 13, status: 'Aguardando…', assignee: '' });
  });

  // M1 da revisão do designer: o status só cedia abaixo do piso, e a 50 colunas o assunto ficava menor que a 40.
  it('o assunto fica com pelo menos metade do espaço: o status longo cede antes, de 40 a 100 colunas', () => {
    for (let width = 40; width <= 100; width += 1) {
      const room = width - 16; // assunto + status
      const row = fitRow(width, 71200, LONG_STATUS);
      expect(row.subject, `${width} colunas`).toBeGreaterThanOrEqual(Math.ceil(room / 2));
      expect(row.subject + row.status.length, `${width} colunas`).toBe(room);
    }
    expect(fitRow(50, 71200, LONG_STATUS)).toEqual({ subject: 23, status: 'Aguardando…', assignee: '' });
    expect(fitRow(60, 71200, LONG_STATUS)).toEqual({ subject: 23, status: 'Aguardando validação…', assignee: '' });
    expect(fitRow(100, 71200, LONG_STATUS)).toEqual({ subject: 84 - 31, status: LONG_STATUS, assignee: '' });
  });

  it('o menor corte do status não para numa preposição: `Em andamento` inteiro, não [Em…]', () => {
    expect(fitRow(38, 71200, 'Em andamento')).toEqual({ subject: 10, status: 'Em andamento', assignee: '' });
  });

  it('o status não é cortado no meio da 1ª palavra enquanto o assunto tiver o piso de 8', () => {
    expect(fitRow(36, 71200, LONG_STATUS)).toEqual({ subject: 9, status: 'Aguardando…', assignee: '' });
  });

  // m2 da revisão do designer: decidido linha a linha, o mesmo nome saía inteiro, cortado ou sumia na mesma lista.
  it('searchAssigneeMax: uma largura de responsável para a lista inteira, pela linha mais apertada', () => {
    const items = RESULTS.slice(0, 3); // Nova, Em andamento e o status longo
    const max = searchAssigneeMax(60, items);
    expect(max).toBe(10); // a linha do status longo: assunto 23 → metade 11, menos o espaço
    const cuts = new Set(items.map((item) => fitRow(60, item.id, item.status, item.assignee, max).assignee));
    expect([...cuts]).toEqual(['Maria…']);
  });

  it('searchAssigneeMax sem resultados: 0, nenhum responsável (não Infinity)', () => {
    expect(searchAssigneeMax(60, [])).toBe(0);
  });

  it('o responsável fica com no máximo metade do que sobra ao assunto e sai da linha abaixo de 8 colunas', () => {
    const who = 'Maria Aparecida dos Santos';
    expect(fitRow(80, 71200, 'Nova', who)).toEqual({ subject: 33, status: 'Nova', assignee: who });
    expect(fitRow(60, 71200, 'Nova', who)).toEqual({ subject: 23, status: 'Nova', assignee: 'Maria Aparecida…' });
    expect(fitRow(50, 71200, 'Nova', who)).toEqual({ subject: 23, status: 'Nova', assignee: 'Maria…' });
    expect(fitRow(36, 71200, 'Nova', who)).toEqual({ subject: 16, status: 'Nova', assignee: '' });
  });
});
