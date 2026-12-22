/**
 * Layout em 60, 80 e 100 colunas (#392): cabeçalho da home, linha de datas do
 * detalhe, divisor do seletor de status e rodapé do detalhe. A #399 soma a linha
 * Autor/Responsável do detalhe e o rodapé da busca aberta.
 *
 * Os quatro achados da issue eram `<Text>` irmãos num `<Box>` em linha: quando a
 * soma passa da largura, o Ink os sobrepõe ou quebra no meio da palavra
 * (`Minhas issue [Abertas · 1 issu`, `Criada em2024-01-01T10:00:`). Os testes
 * checam o texto inteiro numa linha só, o limite de palavra e a altura do frame.
 *
 * As datas esperadas vêm do mesmo `formatDateTime(dateFormats(), iso)` da tela:
 * o fuso é o do sistema, então o teste não depende de onde roda.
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

vi.mock('../../../src/surfaces/tui/hooks/use-issue-detail.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../src/surfaces/tui/hooks/use-issue-detail.js')>();
  return { ...actual, useIssueDetail: vi.fn() };
});

import { Box } from 'ink';

import type { Issue } from '../../../src/index.js';
import { Breadcrumb } from '../../../src/surfaces/tui/components/breadcrumb.js';
import { dateFormats, formatDateTime } from '../../../src/i18n/dates.js';
import { NavigationProvider, type NavigationValue } from '../../../src/surfaces/tui/navigation.js';
import * as useIssueDetailModule from '../../../src/surfaces/tui/hooks/use-issue-detail.js';
import type { IssueDetailState } from '../../../src/surfaces/tui/hooks/use-issue-detail.js';
import * as useIssueSearchModule from '../../../src/surfaces/tui/hooks/use-issue-search.js';
import type { IssueSearchState } from '../../../src/surfaces/tui/hooks/use-issue-search.js';
import * as useMyIssuesModule from '../../../src/surfaces/tui/hooks/use-my-issues.js';
import type { MyIssue } from '../../../src/surfaces/tui/hooks/use-my-issues.js';
import * as useStatusOptionsModule from '../../../src/surfaces/tui/hooks/use-status-options.js';
import { TerminalHeightProvider } from '../../../src/surfaces/tui/hooks/use-terminal-width.js';
import { resetTypingGuard } from '../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { fitSearchLine, HomeScreen } from '../../../src/surfaces/tui/screens/home.js';
import { HomeSelectionProvider } from '../../../src/surfaces/tui/screens/home-selection.js';
import { IssueDetailScreen, subjectRows } from '../../../src/surfaces/tui/screens/issue-detail.js';
import { LoadedIssueProvider } from '../../../src/surfaces/tui/screens/loaded-issue-context.js';
import { symbols } from '../../../src/surfaces/tui/symbols.js';
import { ThemeProvider } from '../../../src/surfaces/tui/theme.js';
import { press } from './helpers/keys.js';
import { renderAtWidth, stripAnsi } from './render-at-width.js';

const WIDTHS = [60, 80, 100] as const;
const HEIGHT = 24;
const ARROW_DOWN = `${String.fromCharCode(0x1b)}[B`;
const LONG_STATUS = 'Aguardando validação do cliente';
const HINTS = '/ busca · f filtro · Ctrl+T jobs';

const STATUS_OPTIONS = [
  { value: 'all', label: 'Todas' },
  { value: 'open', label: 'Abertas' },
  { value: 'closed', label: 'Fechadas' },
  { value: 9, label: LONG_STATUS },
] as const;

const FORMATS = dateFormats();
const fmt = (iso: string): string => formatDateTime(FORMATS, iso);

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

/** Linhas visíveis do frame, sem ANSI. */
function lines(frame: string | undefined): string[] {
  return stripAnsi(frame ?? '').split('\n');
}

/** Frame inteiro numa linha só (para frases que o Ink pode quebrar por palavra). */
function flat(frame: string | undefined): string {
  return stripAnsi(frame ?? '').replace(/\s+/g, ' ');
}

/** Nenhuma linha passa da largura e o frame cabe na altura. */
function expectInsideTerminal(frame: string | undefined, width: number, height = HEIGHT): void {
  const rendered = lines(frame);
  expect(rendered.length).toBeLessThanOrEqual(height);
  for (const line of rendered) expect(line.length).toBeLessThanOrEqual(width);
}

function issues(count: number): MyIssue[] {
  return Array.from({ length: count }, (_unused, index) => ({
    id: index + 1,
    subject: `Issue ${index + 1}`,
    statusName: 'Nova',
  }));
}

const SERVER_MESSAGE = 'Sem permissão para buscar issues nesta instância do Redmine (403).';
const SWEEP = Array.from({ length: 37 }, (_unused, index) => 24 + index); // 24 a 60: alguma largura cai com a palavra na borda

/** Linhas da mensagem que começa com o glyph de falha, até `end` (exclusivo). */
function failureBlock(frame: string | undefined, end: (line: string) => boolean): string[] {
  const rendered = lines(frame);
  const first = rendered.findIndex((line) => line.includes(symbols.cross));
  return rendered.slice(first, rendered.findIndex((line, index) => index > first && end(line)));
}

/**
 * Mensagem inteira, com recuo deslocado (m3 do designer): a 1ª linha leva o glyph de falha e as
 * seguintes alinham com o texto, 2 colunas depois dele. Nenhuma ganha o espaço extra do Ink.
 */
function expectCleanWrap(block: readonly string[], text: string, width: number): void {
  expect(block.map((line) => line.trim()).join(' '), `${width} colunas`).toBe(`${symbols.cross} ${text}`);
  expect(block[0], `${width} colunas`).toMatch(new RegExp(`^ ${symbols.cross} \\S`)); // paddingX da tela, glyph e espaço
  for (const line of block.slice(1)) expect(line, `${width} colunas`).toMatch(/^ {3}\S/); // paddingX + a calha do glyph
}

afterEach(() => {
  resetTypingGuard();
  vi.mocked(useMyIssuesModule.useMyIssues).mockReset();
  vi.mocked(useIssueSearchModule.useIssueSearch).mockReset();
  vi.mocked(useStatusOptionsModule.useStatusOptions).mockReset();
  vi.mocked(useIssueDetailModule.useIssueDetail).mockReset();
});

describe('#392 — cabeçalho da home', () => {
  function renderHome(width: number, count = 12, search: IssueSearchState = { status: 'idle' }) {
    vi.mocked(useMyIssuesModule.useMyIssues).mockReturnValue({
      state: { status: 'loaded', issues: issues(count) },
      retry: vi.fn(),
    });
    vi.mocked(useIssueSearchModule.useIssueSearch).mockReturnValue({ state: search, clear: vi.fn() });
    vi.mocked(useStatusOptionsModule.useStatusOptions).mockReturnValue(STATUS_OPTIONS);
    return renderAtWidth(
      <ThemeProvider>
        <TerminalHeightProvider height={HEIGHT}>
          <NavigationProvider value={navMock()}>
            <HomeSelectionProvider>
              <HomeScreen />
            </HomeSelectionProvider>
          </NavigationProvider>
        </TerminalHeightProvider>
      </ThemeProvider>,
      width,
    );
  }

  /** A linha do cabeçalho, sem as bordas de espaço. */
  function headerLine(frame: string | undefined): string {
    return (lines(frame).find((line) => line.includes('Minhas issues')) ?? '').trim();
  }

  it.each(WIDTHS)('%i colunas: título e contagem inteiros numa linha; dicas inteiras ou ausentes', (width) => {
    const { lastFrame, cleanup } = renderHome(width);
    const header = headerLine(lastFrame());
    expect(header).toMatch(/^Minhas issues \[Abertas\] · 12 issues( {2}\/ busca · f filtro · Ctrl\+T jobs)?$/);
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  it('60 colunas: as dicas não cabem e saem inteiras', () => {
    const { lastFrame, cleanup } = renderHome(60);
    expect(headerLine(lastFrame())).toBe('Minhas issues [Abertas] · 12 issues');
    expect(stripAnsi(lastFrame() ?? '')).not.toContain(HINTS); // o rodapé tem "/ busca," e fica
    cleanup();
  });

  it('100 colunas: as dicas aparecem inteiras', () => {
    const { lastFrame, cleanup } = renderHome(100);
    expect(headerLine(lastFrame())).toBe(`Minhas issues [Abertas] · 12 issues  ${HINTS}`);
    cleanup();
  });

  it('60 colunas: rótulo longo trunca dentro dos colchetes no limite de palavra', async () => {
    const { lastFrame, stdin, cleanup } = renderHome(60, 120);
    await press(stdin, 'f');
    await vi.waitFor(() => expect(lastFrame()).toContain('Filtrar por status'));
    await press(stdin, ARROW_DOWN); // o seletor abre no filtro atual (Abertas)
    await press(stdin, ARROW_DOWN);
    await press(stdin, '\r');
    await vi.waitFor(() => expect(lastFrame()).not.toContain('Filtrar por status'));
    const header = headerLine(lastFrame());
    const match = /^Minhas issues \[(.+)…\] · 120 issues$/.exec(header);
    expect(match).not.toBeNull();
    const shown = match![1]!;
    // Prefixo do rótulo que termina numa palavra inteira (o próximo caractere do original é espaço).
    expect(LONG_STATUS.startsWith(shown)).toBe(true);
    expect(LONG_STATUS[shown.length]).toBe(' ');
    expectInsideTerminal(lastFrame(), 60);
    cleanup();
  });

  it('100 colunas: rótulo longo cabe inteiro', async () => {
    const { lastFrame, stdin, cleanup } = renderHome(100, 120);
    await press(stdin, 'f');
    await vi.waitFor(() => expect(lastFrame()).toContain('Filtrar por status'));
    await press(stdin, ARROW_DOWN); // o seletor abre no filtro atual (Abertas)
    await press(stdin, ARROW_DOWN);
    await press(stdin, '\r');
    await vi.waitFor(() => expect(lastFrame()).not.toContain('Filtrar por status'));
    expect(headerLine(lastFrame())).toContain(`[${LONG_STATUS}] · 120 issues`);
    cleanup();
  });

  it('o rodapé lista o f filtro antes do Ctrl+T jobs', () => {
    const { lastFrame, cleanup } = renderHome(100);
    expect(flat(lastFrame())).toContain('/ busca, f filtro, Ctrl+T jobs, Esc volta.');
    cleanup();
  });

  it.each([40, 50, 60, 80, 100])(
    '%i colunas: o rodapé só quebra entre atalhos, sem tecla longe do verbo nem linha começando em espaço',
    (width) => {
      const { lastFrame, cleanup } = renderHome(width);
      const rendered = lines(lastFrame());
      const start = rendered.findIndex((line) => line.includes('navega,'));
      const footer = rendered.slice(start).filter((line) => line.trim() !== '');
      expect(footer.at(-1)).toContain('Esc volta.');
      for (const pair of ['↑/↓ navega,', '←/→ página,', 'Enter abre,', '/ busca,', 'f filtro,', 'Ctrl+T jobs,', 'Esc volta.']) {
        expect(footer.some((line) => line.includes(pair))).toBe(true);
      }
      for (const line of footer) expect(line).not.toMatch(/^ {2}/); // só o paddingX da tela
      cleanup();
    },
  );

  it('#399: rodapé da busca aberta sem a dica repetida do filtro', async () => {
    const { lastFrame, stdin, cleanup } = renderHome(100);
    await press(stdin, '/');
    await vi.waitFor(() => expect(lastFrame()).toContain('Buscar:'));
    expect(flat(lastFrame())).toContain('Esc fecha a busca, ↑/↓ navega, Enter abre.');
    expect(flat(lastFrame())).not.toContain('O filtro é');
    cleanup();
  });

  it('#399: busca vazia ensina o f em uma frase curta', async () => {
    const { lastFrame, stdin, cleanup } = renderHome(100);
    await press(stdin, '/');
    await vi.waitFor(() => expect(lastFrame()).toContain('Buscar:'));
    expect(flat(lastFrame())).toContain('Digite para buscar. f filtra com a busca fechada.');
    expect(flat(lastFrame())).not.toContain('o filtro de status é');
    cleanup();
  });

  it.each([40, 50, 60])('#399: %i colunas: rodapé da busca só quebra entre pares', async (width) => {
    const { lastFrame, stdin, cleanup } = renderHome(width);
    await press(stdin, '/');
    await vi.waitFor(() => expect(lastFrame()).toContain('Buscar:'));
    const rendered = lines(lastFrame());
    const start = rendered.findIndex((line) => line.includes('fecha a busca,'));
    const footer = rendered.slice(start).filter((line) => line.trim() !== '');
    for (const pair of ['Esc fecha a busca,', '↑/↓ navega,', 'Enter abre.']) {
      expect(footer.some((line) => line.includes(pair))).toBe(true);
    }
    for (const line of footer) expect(line).not.toMatch(/^ {2}/); // só o paddingX da tela
    if (width === 40) expect(footer[1]?.trim()).toBe('Enter abre.');
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  // 38 e 28: o harness não tem a moldura da aplicação; são os úteis de um terminal de 40 e de 30.
  it.each([28, 38, 58, 98])('#402: %i colunas: o campo da busca mantém o espaço depois de Buscar:', async (width) => {
    const { lastFrame, stdin, cleanup } = renderHome(width);
    await press(stdin, '/');
    await vi.waitFor(() => expect(lastFrame()).toContain('Buscar:'));
    expect(stripAnsi(lastFrame() ?? '')).toContain('Buscar: digi'); // a 28, o placeholder já sai cortado
    // O campo não quebra: placeholder cortado com reticência e o filtro na mesma linha, sem o cursor sozinho embaixo.
    const field = lines(lastFrame()).findIndex((line) => line.includes('Buscar:'));
    // A 28 o filtro sai da linha (o cabeçalho logo acima já o mostra); nas outras, fica inteiro ao lado do campo.
    expect(lines(lastFrame())[field]).toMatch(width === 28 ? /Buscar: digite para bu…\s*$/ : /Buscar: digi.*… +\[Abertas\]/);
    expect(lines(lastFrame())[field + 1]?.trim()).toBe('');
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  // Recheck do designer: com status longo o campo ficava sem largura (`Buscar: … [Aguardando validação do` / `cliente]`).
  it.each([38, 48, 58])('#402: %i colunas, status longo: o campo tem prioridade e o filtro cede, numa linha só', async (width) => {
    const { lastFrame, stdin, cleanup } = renderHome(width);
    await press(stdin, 'f');
    await vi.waitFor(() => expect(lastFrame()).toContain('Filtrar por status'));
    await press(stdin, ARROW_DOWN); // o seletor abre no filtro atual (Abertas)
    await press(stdin, ARROW_DOWN);
    await press(stdin, '\r');
    await vi.waitFor(() => expect(lastFrame()).not.toContain('Filtrar por status'));
    await press(stdin, '/');
    await vi.waitFor(() => expect(lastFrame()).toContain('Buscar:'));
    const rendered = lines(lastFrame());
    const field = rendered.findIndex((line) => line.includes('Buscar:'));
    expect(rendered[field]).toMatch(/Buscar: digite para bu/); // 15 colunas de texto, no mínimo
    expect(rendered[field + 1]?.trim()).toBe(''); // o filtro não quebrou para a linha de baixo
    const badge = /\[(.+)\]\s*$/.exec(rendered[field]!);
    if (badge !== null) expect(LONG_STATUS.startsWith(badge[1]!.replace(/…$/, ''))).toBe(true); // cortado, nunca outro texto
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  it.each([28, 38])('#402: %i colunas: login cancelado na busca quebra sem espaço no início da continuação', async (width) => {
    const message = 'Login cancelado. Digite de novo para tentar.';
    const { lastFrame, stdin, cleanup } = renderHome(width, 12, { status: 'auth-aborted', message });
    await press(stdin, '/');
    await vi.waitFor(() => expect(lastFrame()).toContain('Buscar:'));
    const rendered = lines(lastFrame());
    const start = rendered.findIndex((line) => line.includes('Login cancelado.'));
    const block = rendered.slice(start, rendered.findIndex((line, index) => index > start && line.trim() === ''));
    expect(block.length).toBeGreaterThan(1); // a premissa: quebrou
    expect(block.map((line) => line.trim()).join(' ')).toBe(message);
    for (const line of block) expect(line).not.toMatch(/^ {2}/); // só o paddingX da tela
    cleanup();
  });

  it.each(['error-network', 'error-forbidden'] as const)('#402: o %s da busca quebra sem espaço no início da continuação, de 24 a 60 colunas', async (status) => {
    for (const width of SWEEP) {
      const { lastFrame, stdin, cleanup } = renderHome(width, 12, { status, message: SERVER_MESSAGE });
      await press(stdin, '/');
      await vi.waitFor(() => expect(lastFrame()).toContain('Buscar:'));
      expectCleanWrap(failureBlock(lastFrame(), (line) => line.trim() === ''), SERVER_MESSAGE, width);
      cleanup();
      resetTypingGuard(); // o campo da volta anterior deixaria a guarda ligada e o "/" seria ignorado
    }
  });

  it.each([
    ['error-network', `Falha ao carregar suas issues: ${SERVER_MESSAGE}`],
    ['error-forbidden', SERVER_MESSAGE],
  ] as const)('#402: o %s da lista quebra sem espaço no início da continuação, de 24 a 60 colunas', (status, text) => {
    vi.mocked(useMyIssuesModule.useMyIssues).mockReturnValue({ state: { status, message: SERVER_MESSAGE }, retry: vi.fn() });
    vi.mocked(useIssueSearchModule.useIssueSearch).mockReturnValue({ state: { status: 'idle' }, clear: vi.fn() });
    vi.mocked(useStatusOptionsModule.useStatusOptions).mockReturnValue(STATUS_OPTIONS);
    for (const width of SWEEP) {
      const { lastFrame, cleanup } = renderAtWidth(
        <ThemeProvider>
          <TerminalHeightProvider height={HEIGHT}>
            <NavigationProvider value={navMock()}>
              <HomeSelectionProvider>
                <HomeScreen />
              </HomeSelectionProvider>
            </NavigationProvider>
          </TerminalHeightProvider>
        </ThemeProvider>,
        width,
      );
      expectCleanWrap(failureBlock(lastFrame(), (line) => line.includes('tenta de novo.')), text, width);
      cleanup();
    }
  });

  it('#399: erro de rede da lista oferece "r tenta de novo." colado no erro', () => {
    vi.mocked(useMyIssuesModule.useMyIssues).mockReturnValue({
      state: { status: 'error-network', message: 'falhou' },
      retry: vi.fn(),
    });
    vi.mocked(useIssueSearchModule.useIssueSearch).mockReturnValue({ state: { status: 'idle' }, clear: vi.fn() });
    vi.mocked(useStatusOptionsModule.useStatusOptions).mockReturnValue(STATUS_OPTIONS);
    const { lastFrame, cleanup } = renderAtWidth(
      <ThemeProvider>
        <TerminalHeightProvider height={HEIGHT}>
          <NavigationProvider value={navMock()}>
            <HomeSelectionProvider>
              <HomeScreen />
            </HomeSelectionProvider>
          </NavigationProvider>
        </TerminalHeightProvider>
      </ThemeProvider>,
      60,
    );
    const rendered = lines(lastFrame()).map((line) => line.trim());
    const hint = rendered.indexOf('r tenta de novo.');
    expect(hint).toBeGreaterThan(0);
    expect(rendered[hint - 1]).toContain('falhou'); // sem linha em branco entre o erro e a dica
    cleanup();
  });

  it('o divisor do seletor de status vem do glyph horizontalRule (─ × 18)', async () => {
    const { lastFrame, stdin, cleanup } = renderHome(60);
    await press(stdin, 'f');
    await vi.waitFor(() => expect(lastFrame()).toContain('Filtrar por status'));
    expect(lines(lastFrame())).toContain(`   ${'─'.repeat(18)}`); // paddingX da tela + 2 de recuo
    cleanup();
  });
});

describe('#392 — detalhe: linha de datas, journals e rodapé', () => {
  const ISSUE: Issue = {
    id: 321,
    subject: 'Revisar contrato',
    project: { id: 1, name: 'Projeto X' },
    tracker: { id: 1, name: 'Bug' },
    status: { id: 2, name: 'Em andamento' },
    priority: { id: 3, name: 'Alta' },
    author: { id: 5, name: 'Ana' },
    assigned_to: { id: 7, name: 'Bruno' },
    created_on: '2024-01-01T10:00:00Z',
    updated_on: '2024-01-10T15:30:00Z',
    description: 'Passo 1: revisar.',
    custom_fields: [],
    attachments: [],
    relations: [],
    children: [],
    journals: [
      { id: 1, created_on: '2024-01-05T12:00:00Z', user: { id: 9, name: 'Carla' }, notes: 'Feito.', details: [] },
    ],
  };

  function renderDetail(width: number, state: IssueDetailState = { status: 'loaded', issue: ISSUE, lookups: {} }) {
    vi.mocked(useIssueDetailModule.useIssueDetail).mockReturnValue({ state, retry: vi.fn() });
    return renderAtWidth(
      <ThemeProvider>
        <TerminalHeightProvider height={HEIGHT}>
          <NavigationProvider value={navMock()}>
            <HomeSelectionProvider>
              <LoadedIssueProvider>
                <IssueDetailScreen />
              </LoadedIssueProvider>
            </HomeSelectionProvider>
          </NavigationProvider>
        </TerminalHeightProvider>
      </ThemeProvider>,
      width,
    );
  }

  const created = fmt(ISSUE.created_on);
  const updated = fmt(ISSUE.updated_on);

  it.each(WIDTHS)('%i colunas: Criada e Atualizada inteiras numa linha, datas formatadas', (width) => {
    const { lastFrame, cleanup } = renderDetail(width);
    const rendered = lines(lastFrame()).map((line) => line.trim());
    expect(rendered).toContain(`Criada ${created} · Atualizada ${updated}`);
    expect(stripAnsi(lastFrame() ?? '')).not.toContain('2024-01-01T');
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  it('50 colunas: o par Atualizada desce inteiro, rótulos alinhados, frame cabe na altura', () => {
    const { lastFrame, cleanup } = renderDetail(50);
    const rendered = lines(lastFrame()).map((line) => line.trim());
    expect(rendered).toContain(`Criada      ${created}`); // #399: coluna de rótulo de 12, a de "Responsável "
    expect(rendered).toContain(`Atualizada  ${updated}`);
    expectInsideTerminal(lastFrame(), 50);
    cleanup();
  });

  it('a linha extra das datas sai da viewport: o frame tem a mesma altura em 50 e 60 colunas', () => {
    // Descrição longa: a viewport rola nas duas larguras (com rolagem ela ganha a linha do indicador).
    const description = Array.from({ length: 20 }, (_unused, index) => `Linha ${index + 1}`).join('\n');
    const state: IssueDetailState = { status: 'loaded', issue: { ...ISSUE, description }, lookups: {} };
    const narrow = renderDetail(50, state);
    const narrowRows = lines(narrow.lastFrame()).length;
    narrow.cleanup();
    const wide = renderDetail(60, state);
    expect(lines(wide.lastFrame()).length).toBe(narrowRows);
    wide.cleanup();
  });

  it('cabeçalho do journal usa o mesmo formatador de data', () => {
    const { lastFrame, cleanup } = renderDetail(100);
    expect(lines(lastFrame()).map((line) => line.trim())).toContain(`Carla · ${fmt('2024-01-05T12:00:00Z')}`);
    cleanup();
  });

  it.each(WIDTHS)('%i colunas: rodapé carregado sem "Pressione"', (width) => {
    const { lastFrame, cleanup } = renderDetail(width);
    expect(flat(lastFrame())).toContain('Ctrl+O exporta, Ctrl+T jobs, b volta.');
    expect(flat(lastFrame())).not.toContain('Pressione');
    cleanup();
  });

  it('rodapé com erro oferece o r sem repetir verbo', () => {
    const { lastFrame, cleanup } = renderDetail(60, { status: 'error-network', message: 'falhou' });
    expect(flat(lastFrame())).toContain('r tenta de novo, Ctrl+T jobs, b volta.');
    expect(flat(lastFrame())).not.toContain('Pressione');
    cleanup();
  });

  it('rodapé carregando mostra só Ctrl+T e b', () => {
    const { lastFrame, cleanup } = renderDetail(60, { status: 'loading' });
    expect(flat(lastFrame())).toContain('Ctrl+T jobs, b volta.');
    expect(flat(lastFrame())).not.toContain('exporta');
    cleanup();
  });

  // 38: o harness não tem a moldura da aplicação, então 38 aqui são os 36 úteis de um terminal de 40, onde o rodapé quebra (#407).
  it.each([38, 50])('#399: %i colunas: rodapé quebrado sai da viewport, o frame não passa da altura', (width) => {
    const description = Array.from({ length: 40 }, (_unused, index) => `Linha ${index + 1}`).join('\n'); // a viewport rola
    const state: IssueDetailState = { status: 'loaded', issue: { ...ISSUE, description }, lookups: {} };
    const { lastFrame, cleanup } = renderDetail(width, state);
    expect(flat(lastFrame())).toContain('Ctrl+O exporta, Ctrl+T jobs, b volta.');
    expect(lines(lastFrame())).toHaveLength(HEIGHT - 3); // a tela recebe a altura sem a moldura e desconta o breadcrumb (3: texto, borda e margem)
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  it.each([40, 60, 100])('#407: terminal de %i colunas: rodapé carregado só quebra entre pares, sem linha começando em espaço', (width) => {
    const { lastFrame, cleanup } = renderDetail(width - 2); // o harness não tem a moldura da aplicação (2 colunas)
    const rendered = lines(lastFrame());
    const footer = rendered.slice(rendered.findIndex((line) => line.includes('exporta,'))).filter((line) => line.trim() !== '');
    expect(footer.at(-1)).toContain('b volta.');
    for (const pair of ['Ctrl+O exporta,', 'Ctrl+T jobs,', 'b volta.']) {
      expect(footer.some((line) => line.includes(pair))).toBe(true);
    }
    for (const line of footer) expect(line).not.toMatch(/^ {2}/); // só o paddingX da tela
    cleanup();
  });

  it('#399: terminal de 40 colunas: rodapé de erro quebrado cabe na altura', () => {
    const { lastFrame, cleanup } = renderDetail(38, { status: 'error-network', message: 'falhou' }); // 38: sem a moldura da aplicação (#407)
    expect(flat(lastFrame())).toContain('r tenta de novo, Ctrl+T jobs, b volta.');
    expect(lines(lastFrame()).some((line) => line.includes('r tenta de novo, Ctrl+T jobs, b volta.'))).toBe(false); // a premissa: quebrou
    expectInsideTerminal(lastFrame(), 38, HEIGHT - 3);
    cleanup();
  });
  it.each([
    ['error-network', `Falha ao carregar a issue: ${SERVER_MESSAGE}`],
    ['error-forbidden', SERVER_MESSAGE],
    ['error-not-found', SERVER_MESSAGE],
  ] as const)('#402: o %s do detalhe quebra sem espaço no início da continuação, de 24 a 60 colunas', (status, text) => {
    for (const width of SWEEP) {
      const { lastFrame, cleanup } = renderDetail(width, { status, message: SERVER_MESSAGE });
      expectCleanWrap(failureBlock(lastFrame(), (line) => line.trim() === ''), text, width);
      cleanup();
    }
  });

  // #402: a sonda do designer — moldura, Breadcrumb real e a altura sem a moldura, como o AppShell monta.
  // Assunto de 42 colunas, comum no Redmine: quebra em 2 linhas a 40 e a 50; a 60 cabe numa.
  const LONG_SUBJECT = 'Revisar contrato do fornecedor de licenças';
  const DESCRIPTION = Array.from({ length: 40 }, (_unused, index) => `Linha ${index + 1}`).join('\n');

  /** O detalhe como no app: moldura, Breadcrumb real e a altura já sem a moldura. */
  function renderFramedDetail(width: number, issue: Partial<Issue>, height = HEIGHT) {
    vi.mocked(useIssueDetailModule.useIssueDetail).mockReturnValue({
      state: { status: 'loaded', issue: { ...ISSUE, description: DESCRIPTION, ...issue }, lookups: {} },
      retry: vi.fn(),
    });
    return renderAtWidth(
      <ThemeProvider>
        <Box flexDirection="column" minHeight={height - 2} borderStyle="single">
          <Breadcrumb stack={['welcome', 'home', 'issue-detail']} />
          <TerminalHeightProvider height={height - 2}>
            <NavigationProvider value={navMock()}>
              <HomeSelectionProvider>
                <LoadedIssueProvider>
                  <IssueDetailScreen />
                </LoadedIssueProvider>
              </HomeSelectionProvider>
            </NavigationProvider>
          </TerminalHeightProvider>
        </Box>
      </ThemeProvider>,
      width,
    );
  }

  it.each([
    [40, ISSUE.subject],
    [40, LONG_SUBJECT],
    [50, LONG_SUBJECT],
    [60, LONG_SUBJECT],
    [60, `${LONG_SUBJECT} e do anexo de serviços`],
    [40, `${LONG_SUBJECT} ${'e dos anexos de serviços do contrato '.repeat(5)}`.trim()], // ~230: o assunto para em 3 linhas
  ])('#402: terminal de %i×24 com a moldura: o detalhe rolando cabe na tela (assunto "%s")', (width, subject) => {
    const { lastFrame, cleanup } = renderFramedDetail(width, { subject });
    expect(flat(lastFrame())).toContain('b volta.');
    const shown = stripAnsi(lastFrame() ?? '').replace(/[│\s]+/g, ' '); // sem a borda da moldura
    if (subject.length < 100) expect(shown).toContain(`#321 ${subject}`); // quebra, mas sai inteiro
    else expect(shown).toMatch(/#321 Revisar contrato .+… \[Em andamento\]/); // até 3 linhas, a última com reticência
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  // B1 da revisão do designer: [status] e prioridade eram <Text> irmãos e um status longo quebrava fora da conta da viewport.
  it.each([
    [40, 'Aguardando validação do cliente', 'Alta'],
    [40, 'Aguardando aprovação do gestor', 'Alta'],
    [40, 'Aguardando validação do cliente', 'Normal'],
    [50, 'Aguardando validação do cliente', 'Imediata'],
    [60, 'Aguardando validação do cliente', 'Alta'],
  ])('#402: terminal de %i×24, status "%s" e prioridade %s: status e prioridade numa linha, o frame cabe', (width, status, priority) => {
    const { lastFrame, cleanup } = renderFramedDetail(width, {
      subject: LONG_SUBJECT,
      status: { id: 9, name: status },
      priority: { id: 4, name: priority },
    });
    const statusLine = lines(lastFrame()).find((line) => line.includes('[Aguardando'));
    expect(statusLine).toMatch(new RegExp(`\\] ${priority} *│$`)); // o ] e a prioridade na mesma linha do [
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  it('#402: terminal de 40×19, abaixo do mínimo de 22: a viewport fica no piso de 3 linhas (2 de texto + o indicador)', () => {
    const { lastFrame, cleanup } = renderFramedDetail(40, {}, 19);
    expect(flat(lastFrame())).toMatch(/ 1-2\/\d+ /); // piso 2 daria 1-1, piso 6 daria 1-5, piso 1 nem mostra o indicador
    cleanup();
  });
});

describe('#399 — detalhe: linha Autor/Responsável', () => {
  const LONG_AUTHOR = 'Maria Aparecida dos Santos Albuquerque Ferreira'; // 47: não cabe com o responsável abaixo de 100 colunas
  const ISSUE: Issue = {
    id: 321,
    subject: 'Revisar contrato',
    project: { id: 1, name: 'Projeto X' },
    tracker: { id: 1, name: 'Bug' },
    status: { id: 2, name: 'Em andamento' },
    priority: { id: 3, name: 'Alta' },
    author: { id: 5, name: 'Ana' },
    assigned_to: { id: 7, name: 'Bruno' },
    created_on: '2024-01-01T10:00:00Z',
    updated_on: '2024-01-10T15:30:00Z',
    description: Array.from({ length: 30 }, (_unused, index) => `Linha ${index + 1}`).join('\n'), // a viewport rola
    custom_fields: [],
    attachments: [],
    relations: [],
    children: [],
    journals: [],
  };
  const LONG: Issue = { ...ISSUE, author: { id: 5, name: LONG_AUTHOR }, assigned_to: { id: 7, name: 'João Pedro Cavalcanti' } };
  const created = fmt(ISSUE.created_on);
  const updated = fmt(ISSUE.updated_on);

  function renderDetail(width: number, issue: Issue) {
    vi.mocked(useIssueDetailModule.useIssueDetail).mockReturnValue({
      state: { status: 'loaded', issue, lookups: {} },
      retry: vi.fn(),
    });
    return renderAtWidth(
      <ThemeProvider>
        <TerminalHeightProvider height={HEIGHT}>
          <NavigationProvider value={navMock()}>
            <HomeSelectionProvider>
              <LoadedIssueProvider>
                <IssueDetailScreen />
              </LoadedIssueProvider>
            </HomeSelectionProvider>
          </NavigationProvider>
        </TerminalHeightProvider>
      </ThemeProvider>,
      width,
    );
  }

  /** Linhas do frame sem ANSI e sem as bordas de espaço. */
  function trimmed(frame: string | undefined): string[] {
    return lines(frame).map((line) => line.trim());
  }

  it.each(WIDTHS)('%i colunas, nomes curtos: Autor e Responsável numa linha, sem dois-pontos', (width) => {
    const { lastFrame, cleanup } = renderDetail(width, ISSUE);
    expect(trimmed(lastFrame())).toContain('Autor Ana · Responsável Bruno');
    expect(stripAnsi(lastFrame() ?? '')).not.toContain('Autor:');
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  it('100 colunas, nomes longos: os dois pares inteiros numa linha', () => {
    const { lastFrame, cleanup } = renderDetail(100, LONG);
    const rendered = trimmed(lastFrame());
    expect(rendered).toContain(`Autor ${LONG_AUTHOR} · Responsável João Pedro Cavalcanti`);
    expect(rendered).toContain(`Criada ${created} · Atualizada ${updated}`);
    cleanup();
  });

  it.each([50, 60, 80])('%i colunas, nomes longos: empilha os 4 pares com os valores na coluna 13', (width) => {
    const { lastFrame, cleanup } = renderDetail(width, LONG);
    const rendered = trimmed(lastFrame());
    const author = rendered.find((line) => line.startsWith('Autor '));
    expect(author).toBeDefined();
    const room = width - 6 - 12; // largura útil do detalhe menos a coluna de rótulo
    const shown = LONG_AUTHOR.length <= room ? LONG_AUTHOR : `${LONG_AUTHOR.slice(0, room - 1)}…`; // em 80 cabe inteiro
    expect(author).toBe(`Autor       ${shown}`);
    expect(rendered).toContain('Responsável João Pedro Cavalcanti');
    expect(rendered).toContain(`Criada      ${created}`);
    expect(rendered).toContain(`Atualizada  ${updated}`);
    expectInsideTerminal(lastFrame(), width);
    cleanup();
  });

  it('sem responsável: o placeholder ocupa o lugar do nome, numa linha ou empilhado', () => {
    const issue: Issue = { ...ISSUE };
    delete issue.assigned_to; // exactOptionalPropertyTypes: ausente, não undefined
    const wide = renderDetail(100, issue);
    expect(trimmed(wide.lastFrame())).toContain('Autor Ana · Responsável —');
    wide.cleanup();
    const narrow = renderDetail(50, issue);
    expect(trimmed(narrow.lastFrame())).toContain('Responsável —');
    narrow.cleanup();
  });

  it('as linhas a mais do bloco empilhado saem da viewport: o frame tem a mesma altura em 50, 60 e 100', () => {
    const heights = [50, 60, 100].map((width) => {
      const { lastFrame, cleanup } = renderDetail(width, LONG);
      const rows = lines(lastFrame()).length;
      cleanup();
      return rows;
    });
    expect(heights).toEqual([HEIGHT - 3, HEIGHT - 3, HEIGHT - 3]); // a tela recebe a altura sem a moldura e desconta o breadcrumb (3)
  });
});

describe('#402 — fitSearchLine', () => {
  const PLACEHOLDER = 19; // `digite para buscar…`

  it('filtro curto: campo com o que sobra, filtro inteiro', () => {
    expect(fitSearchLine(28, PLACEHOLDER, 'Abertas')).toEqual({ field: 18, label: 'Abertas' });
    expect(fitSearchLine(80, PLACEHOLDER, 'Abertas')).toEqual({ field: 20, label: 'Abertas' }); // o campo não pede mais que o placeholder + cursor
  });

  it('filtro longo: o campo fica no piso de 16 e o filtro é cortado no limite de palavra', () => {
    expect(fitSearchLine(38, PLACEHOLDER, LONG_STATUS)).toEqual({ field: 20, label: 'Aguardando…' }); // o que o corte liberou volta ao campo
    expect(fitSearchLine(48, PLACEHOLDER, LONG_STATUS)).toEqual({ field: 20, label: 'Aguardando validação…' }); // sem o "do" pendurado
  });

  it('nem a 1ª palavra do filtro cabe: ele sai da linha em vez de cortar no meio dela (m1 do designer)', () => {
    expect(fitSearchLine(28, PLACEHOLDER, LONG_STATUS)).toEqual({ field: 20, label: '' }); // era [Aguardan…]
  });

  it('só a preposição cabe: o filtro sai da linha, sem [Em…] (reverificação do designer)', () => {
    expect(fitSearchLine(28, PLACEHOLDER, 'Em andamento')).toEqual({ field: 20, label: '' });
    expect(fitSearchLine(34, PLACEHOLDER, 'Em andamento')).toEqual({ field: 19, label: 'Em andamento' });
  });

  it('sem espaço para o filtro, ele sai da linha', () => {
    expect(fitSearchLine(16, PLACEHOLDER, 'Abertas')).toEqual({ field: 16, label: '' });
  });

  it('filtro escondido devolve o espaço ao campo, até o placeholder + cursor (review da PR #416)', () => {
    expect(fitSearchLine(20, PLACEHOLDER, 'Todos')).toEqual({ field: 20, label: '' });
    expect(fitSearchLine(18, PLACEHOLDER, 'Todos')).toEqual({ field: 18, label: '' });
  });

  it('linha menor que o piso: o campo ocupa a linha toda', () => {
    expect(fitSearchLine(10, PLACEHOLDER, 'Abertas')).toEqual({ field: 10, label: '' });
  });
});

describe('#402 — subjectRows (assunto do detalhe)', () => {
  it('cabe em até 3 linhas: quebra por palavra, sem reticência', () => {
    expect(subjectRows('#7 Revisar contrato', 40)).toEqual(['#7 Revisar contrato']);
    expect(subjectRows('#7 Revisar contrato do fornecedor', 12)).toEqual(['#7 Revisar', 'contrato do', 'fornecedor']);
  });

  it('passa de 3 linhas: a 3ª termina com reticência no limite de palavra', () => {
    expect(subjectRows('#7 Revisar contrato do fornecedor de licenças', 12)).toEqual(['#7 Revisar', 'contrato do', 'fornecedor…']);
  });

  it('palavra maior que a largura: corte à força, nenhuma linha passa da largura', () => {
    const rows = subjectRows(`#7 ${'x'.repeat(50)}`, 12);
    expect(rows).toHaveLength(3);
    for (const row of rows) expect(row.length).toBeLessThanOrEqual(12);
    expect(rows[2]!.endsWith('…')).toBe(true);
  });
});
