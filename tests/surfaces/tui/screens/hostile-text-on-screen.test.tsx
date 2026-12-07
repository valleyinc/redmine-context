/**
 * #389: texto do Redmine com sequências de terminal nunca chega cru ao frame.
 *
 * O Ink remove CSI, mas deixa passar OSC: um OSC 52 (`ESC ] 52 ; c ; <base64> BEL`) escreve na área de
 * transferência de quem abre a issue, e um OSC 8 forja um link. Qualquer membro do projeto põe isso
 * num assunto, num nome de anexo ou numa nota.
 *
 * - lista (home): hooks REAIS, com o core mockado na fronteira (`src/index.js`). A limpeza vive nos
 *   hooks, e só assim o teste passa por ela. Cobre a lista, o seletor de status e a busca;
 * - detalhe: hook mockado (a limpeza vive na tela, porque a issue crua segue para o export), com
 *   OSC no assunto, nos nomes, na descrição, numa nota e no nome do anexo.
 *
 * O frame passa só pela remoção do SGR das cores do próprio Ink antes da asserção: o que sobrar de
 * ESC, BEL, `]52;` ou `]8;` veio do Redmine.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/index.js')>();
  return {
    ...actual,
    resolveApiKey: vi.fn(),
    createHttpClient: vi.fn(),
    listIssues: vi.fn(),
    fetchEnumerations: vi.fn(),
    fetchIssueSearch: vi.fn(),
  };
});

vi.mock('../../../../src/surfaces/tui/hooks/use-auth-guard.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/surfaces/tui/hooks/use-auth-guard.js')>();
  return { ...actual, useAuthGuard: vi.fn() };
});

vi.mock('../../../../src/surfaces/tui/hooks/use-issue-detail.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/surfaces/tui/hooks/use-issue-detail.js')>();
  return { ...actual, useIssueDetail: vi.fn() };
});

import { Text } from 'ink';
import * as core from '../../../../src/index.js';
import type { HttpClient, Issue } from '../../../../src/index.js';
import { useAuthGuard, type UseAuthGuardResult } from '../../../../src/surfaces/tui/hooks/use-auth-guard.js';
import { resetEscapeInterceptor } from '../../../../src/surfaces/tui/hooks/use-escape-interceptor.js';
import { useIssueDetail } from '../../../../src/surfaces/tui/hooks/use-issue-detail.js';
import { resetTypingGuard } from '../../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { NavigationProvider, type NavigationValue } from '../../../../src/surfaces/tui/navigation.js';
import { HomeSelectionProvider } from '../../../../src/surfaces/tui/screens/home-selection.js';
import { HomeScreen } from '../../../../src/surfaces/tui/screens/home.js';
import { IssueDetailScreen } from '../../../../src/surfaces/tui/screens/issue-detail.js';
import { LoadedIssueProvider, useLoadedIssue } from '../../../../src/surfaces/tui/screens/loaded-issue-context.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { HOSTILE_FILENAME, HOSTILE_LINK } from '../../../fixtures/hostile-server-text.js';
import { press, pressUntil, typeText } from '../helpers/keys.js';
import { renderAtWidth, type RenderAtWidthResult } from '../render-at-width.js';

const SGR = /\u001b\[[0-9;]*m/g; // cores do próprio Ink; o resto de ESC veio do Redmine
const OSC_52 = '\u001b]52;c;ZXZpbA==\u0007';
const PAGE_DOWN = '\u001b[6~';
const WIDTHS = [60, 100] as const;
const FAKE_HTTP_CLIENT: HttpClient = { get: vi.fn(), getBinary: vi.fn() };
const passthroughGuard = vi.fn<UseAuthGuardResult['guard']>((operation) => operation());

/** Frame sem as cores do Ink, para procurar o que o Redmine injetou. */
function visible(result: RenderAtWidthResult): string {
  return (result.lastFrame() ?? '').replace(SGR, '');
}

/** Nada de sequência de terminal no frame: nem ESC, nem BEL, nem o corpo de um OSC 52 ou OSC 8. */
function expectNoTerminalSequence(frame: string): void {
  expect(frame).not.toContain('\u001b');
  expect(frame).not.toContain('\u0007');
  expect(frame).not.toContain(']52;');
  expect(frame).not.toContain(']8;');
}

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

beforeEach(() => {
  vi.stubEnv('REDMINE_URL', 'https://redmine.example');
  vi.mocked(useAuthGuard).mockReturnValue({ guard: passthroughGuard as UseAuthGuardResult['guard'] });
  vi.mocked(core.resolveApiKey).mockResolvedValue('api-key');
  vi.mocked(core.createHttpClient).mockReturnValue(FAKE_HTTP_CLIENT);
});

afterEach(() => {
  mounted?.unmount();
  mounted?.cleanup();
  mounted = undefined;
  resetTypingGuard();
  resetEscapeInterceptor();
  vi.unstubAllEnvs();
  vi.mocked(core.listIssues).mockReset();
  vi.mocked(core.fetchEnumerations).mockReset();
  vi.mocked(core.fetchIssueSearch).mockReset();
  vi.mocked(useIssueDetail).mockReset();
});

describe('TUI: lista da home com OSC no texto do Redmine (#389)', () => {
  function renderHome(columns: number): RenderAtWidthResult {
    vi.mocked(core.listIssues).mockResolvedValue([
      { id: 7, subject: `Boleto ${OSC_52}duplicado ${HOSTILE_LINK}`, status: { id: 1, name: `Nova${OSC_52}` } },
    ] as Awaited<ReturnType<typeof core.listIssues>>);
    vi.mocked(core.fetchEnumerations).mockResolvedValue({
      status: new Map([[1, `Em ${HOSTILE_LINK} Andamento`]]),
      tracker: new Map(),
      priority: new Map(),
    } as Awaited<ReturnType<typeof core.fetchEnumerations>>);
    vi.mocked(core.fetchIssueSearch).mockResolvedValue({
      content: '',
      items: [{ id: 8, subject: `Relatório ${HOSTILE_FILENAME}`, status: `Fila${OSC_52}`, assignee: `Ana ${HOSTILE_LINK}` }],
      count: 1,
      degraded: false,
      warnings: [],
    } as unknown as Awaited<ReturnType<typeof core.fetchIssueSearch>>);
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
    return mounted;
  }

  it.each(WIDTHS)('em %i colunas a lista mostra o assunto e o status limpos', async (columns) => {
    const result = renderHome(columns);
    await vi.waitFor(() => expect(visible(result)).toContain('#7'));
    const frame = visible(result);
    expectNoTerminalSequence(frame);
    expect(frame).toContain('Boleto duplicado link');
    expect(frame).toContain('[Nova]');
  });

  it('o seletor de status mostra o nome da instância limpo', async () => {
    const result = renderHome(100);
    await vi.waitFor(() => expect(visible(result)).toContain('#7'));
    await press(result.stdin, 'f');
    await vi.waitFor(() => expect(visible(result)).toContain('Em link Andamento'));
    expectNoTerminalSequence(visible(result));
  });

  it('os resultados da busca mostram assunto, status e responsável limpos', async () => {
    const result = renderHome(100);
    await vi.waitFor(() => expect(visible(result)).toContain('#7'));
    await press(result.stdin, '/');
    await typeText(result.stdin, 'rel');
    await vi.waitFor(() => expect(visible(result)).toContain('#8'), { timeout: 2000 });
    const frame = visible(result);
    expectNoTerminalSequence(frame);
    expect(frame).toContain('Relatório ab.pdf');
    expect(frame).toContain('[Fila]');
    expect(frame).toContain('Ana link');
  });
});

describe('TUI: detalhe da issue com OSC no texto do Redmine (#389)', () => {
  const HOSTILE_ISSUE: Issue = {
    id: 42,
    subject: `Falha no café ${OSC_52}com 👩‍💻`,
    description: `Primeira ${HOSTILE_LINK} linha\r\n\r\nSegunda\tlinha ${OSC_52}`,
    project: { id: 1, name: `Projeto ${OSC_52}` },
    tracker: { id: 1, name: 'Bug' },
    status: { id: 1, name: `Nova${OSC_52}` },
    priority: { id: 1, name: `Alta${HOSTILE_LINK}` },
    author: { id: 1, name: `Ana ${OSC_52}Autora` },
    assigned_to: { id: 2, name: `Bruno ${HOSTILE_LINK}` },
    created_on: '2024-01-01T10:00:00Z',
    updated_on: '2024-01-02T10:00:00Z',
    custom_fields: [{ id: 4, name: `Cliente ${HOSTILE_LINK}`, value: `Acme ${OSC_52}`, raw_value: `Acme ${OSC_52}` }],
    journals: [
      {
        id: 1,
        created_on: '2024-01-03T10:00:00Z',
        user: { id: 3, name: `Carla ${OSC_52}` },
        notes: `Nota com ${HOSTILE_LINK} e ${OSC_52}clipboard`,
        details: [
          { property: 'attr', name: 'status_id', old_value: '9', new_value: '1' }, // 9 só existe no lookup hostil
          { property: 'cf', name: '4', old_value: `Beta ${HOSTILE_LINK}`, new_value: `Acme ${OSC_52}` },
          { property: 'relation', name: `vizinha${OSC_52}`, new_value: `77${HOSTILE_LINK}` },
          { property: 'attachment', name: `planilha${OSC_52}.xlsx`, new_value: HOSTILE_FILENAME },
        ],
      },
    ],
    attachments: [{ id: 5, filename: HOSTILE_FILENAME, filesize: 2048, content_type: 'application/pdf', created_on: '2024-01-01T10:00:00Z', content_url: 'https://redmine.example/attachments/download/5/ab.pdf' }],
    relations: [],
    children: [],
  };

  /** Lookups do histórico com OSC: a tela que limpasse a issue e esquecesse os lookups vazaria o status 9. */
  const HOSTILE_LOOKUPS = {
    status: new Map([[9, `Fila ${OSC_52}interna`]]),
    user: new Map([[3, `Carla ${HOSTILE_LINK}`]]),
  };

  /** O export recebe o MESMO objeto do hook: nem cópia limpa, nem cópia crua. */
  function Probe() {
    const { issue } = useLoadedIssue();
    return issue !== undefined ? <Text>{issue === HOSTILE_ISSUE ? 'export-cru' : 'export-alterado'}</Text> : null;
  }

  function renderDetail(columns: number): RenderAtWidthResult {
    vi.mocked(useIssueDetail).mockReturnValue({
      state: { status: 'loaded', issue: HOSTILE_ISSUE, lookups: HOSTILE_LOOKUPS },
      retry: vi.fn(),
    });
    mounted = renderAtWidth(
      <ThemeProvider>
        <NavigationProvider value={navMock(['welcome', 'home', 'issue-detail'])}>
          <HomeSelectionProvider>
            <LoadedIssueProvider>
              <IssueDetailScreen />
              <Probe />
            </LoadedIssueProvider>
          </HomeSelectionProvider>
        </NavigationProvider>
      </ThemeProvider>,
      columns,
    );
    return mounted;
  }

  it.each(WIDTHS)('em %i colunas assunto, nomes, descrição, nota e anexo saem limpos', async (columns) => {
    const result = renderDetail(columns);
    await vi.waitFor(() => expect(visible(result)).toContain('#42'));
    const frame = visible(result);
    expectNoTerminalSequence(frame);
    expect(frame).toContain('Falha no café com 👩‍💻');
    expect(frame).toContain('[Nova]');
    expect(frame).toContain('Ana Autora');
    expect(frame).toContain('Bruno link');
    expect(frame).toContain('Primeira link linha');
    expect(frame).toContain('Segunda linha');
    expect(frame).toContain('Carla');
    expect(frame).toContain('Nota com link e clipboard');

    await pressUntil(result.stdin, PAGE_DOWN, () => expect(visible(result)).toContain('Anexos')); // anexos no fim da viewport
    const attachments = visible(result);
    expect(attachments).toContain('ab.pdf');
    for (const each of result.frames) expectNoTerminalSequence(each.replace(SGR, '')); // todo frame da rolagem, não só o último
  });

  it('o histórico resolve status pelo lookup, CF, relação e anexo, tudo limpo', async () => {
    const result = renderDetail(100);
    await vi.waitFor(() => expect(visible(result)).toContain('#42'));
    await pressUntil(result.stdin, PAGE_DOWN, () => expect(visible(result)).toContain('Anexos'));
    const frame = result.frames.map((each) => each.replace(SGR, '')).join('\n');
    expect(frame).toContain('Fila interna (#9)');
    expect(frame).toContain('Cliente link: Beta link');
    expect(frame).toContain('Acme');
    expect(frame).toContain('vizinha');
    expect(frame).toContain('planilha.xlsx');
    for (const each of result.frames) expectNoTerminalSequence(each.replace(SGR, ''));
  });

  it('a issue crua segue para o export: o bundle continua igual ao da CLI e do MCP', async () => {
    const result = renderDetail(100);
    await vi.waitFor(() => expect(visible(result)).toContain('export-cru'));
  });
});
