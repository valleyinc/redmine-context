/**
 * Testes da tela de detalhe de issue (#31) — substitui o placeholder da #29.
 * Carrega a issue completa via `../hooks/use-issue-detail.js` (mockado aqui —
 * a busca em si já é coberta por `use-issue-detail.test.tsx`) e
 * `../screens/home-selection.js` (mockado via provider real, só para injetar
 * `selectedIssueId`). Cobre: render completo com fixture rica (metadados +
 * descrição + journals), viewport rolável (scroll muda a janela, limites de
 * topo/fundo), estados de carregamento/erro (rede/403/404/auth-aborted) e a
 * navegação de volta (`b`, mesmo padrão de `doctor.tsx`/`config.tsx` — o Esc
 * global que preserva a posição da home é coberto por
 * `home-selection.test.tsx`, no nível de integração). Escrito ANTES da
 * implementação (TDD).
 *
 * Anexos (#32): seção "Anexos" dentro do MESMO `ScrollView` (após os
 * journals) — nome, tamanho humanizado, `content_type` e badge textual de
 * status de extração (mapeamento local, ver `../../../../src/surfaces/tui/attachment-status.ts`).
 * Usa fixtures próprias e enxutas (sem journals) para a seção aparecer sem
 * precisar rolar; a rolagem com MUITOS anexos é coberta à parte, reutilizando
 * o mesmo mecanismo de `ScrollView` já testado acima.
 *
 * As teclas passam por `press` (`../helpers/keys.ts`), que só devolve com o
 * React assentado: uma AUSÊNCIA lida logo depois já é definitiva (#357).
 */
import { Text } from 'ink';
import { render } from 'ink-testing-library';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../src/surfaces/tui/hooks/use-issue-detail.js', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../../../src/surfaces/tui/hooks/use-issue-detail.js')>();
  return { ...actual, useIssueDetail: vi.fn() };
});

import type { Attachment, Issue } from '../../../../src/index.js';
import { dateFormats, formatDateTime } from '../../../../src/i18n/dates.js';
import * as useIssueDetailModule from '../../../../src/surfaces/tui/hooks/use-issue-detail.js';
import type { IssueDetailState } from '../../../../src/surfaces/tui/hooks/use-issue-detail.js';
import { NavigationProvider, type NavigationValue } from '../../../../src/surfaces/tui/navigation.js';
import { HomeSelectionProvider } from '../../../../src/surfaces/tui/screens/home-selection.js';
import { IssueDetailScreen } from '../../../../src/surfaces/tui/screens/issue-detail.js';
import { LoadedIssueProvider, useLoadedIssue } from '../../../../src/surfaces/tui/screens/loaded-issue-context.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { MODIFIERS, ctrl, press } from '../helpers/keys.js';

/** Caractere ESC (0x1B) — prefixo das sequências CSI de seta abaixo. */
const ESC = String.fromCharCode(0x1b);
const ARROW_DOWN = `${ESC}[B`;
const PAGE_DOWN = `${ESC}[6~`;
const PAGE_UP = `${ESC}[5~`;

/** Fixture rica: metadados completos + descrição multi-linha + vários journals (força a rolagem). */
const RICH_ISSUE: Issue = {
  id: 123,
  subject: 'Login falha com 2FA habilitado',
  project: { id: 1, name: 'Projeto X' },
  tracker: { id: 1, name: 'Bug' },
  status: { id: 2, name: 'Em andamento' },
  priority: { id: 3, name: 'Alta' },
  author: { id: 5, name: 'Ana Autora' },
  assigned_to: { id: 7, name: 'Bruno Responsável' },
  created_on: '2024-01-01T10:00:00Z',
  updated_on: '2024-01-10T15:30:00Z',
  description: 'Passo 1: habilitar 2FA.\nPasso 2: tentar logar.\nPasso 3: observar o erro 500.',
  custom_fields: [],
  attachments: [],
  relations: [],
  children: [],
  journals: Array.from({ length: 8 }, (_unused, index) => ({
    id: index + 1,
    created_on: `2024-01-0${(index % 9) + 1}T12:00:00Z`,
    user: { id: 10 + index, name: `Usuário ${index + 1}` },
    notes: `Nota de acompanhamento número ${index + 1}.`,
    details: [{ property: 'attr', name: 'status_id', old_value: '1', new_value: '2' }],
  })),
};

function navMock(overrides: Partial<NavigationValue> = {}): NavigationValue {
  return {
    stack: ['welcome', 'home', 'issue-detail'],
    current: 'issue-detail',
    push: vi.fn(),
    navigate: vi.fn(),
    pop: vi.fn(),
    replace: vi.fn(),
    resetTo: vi.fn(),
    popTo: vi.fn(),
    ...overrides,
  };
}

function mockState(state: IssueDetailState, retry: () => void = vi.fn()): void {
  vi.mocked(useIssueDetailModule.useIssueDetail).mockReturnValue({ state, retry });
}

function renderDetail(nav: NavigationValue = navMock()) {
  const utils = render(
    <ThemeProvider>
      <NavigationProvider value={nav}>
        <HomeSelectionProvider>
          <LoadedIssueProvider>
            <IssueDetailScreen />
          </LoadedIssueProvider>
        </HomeSelectionProvider>
      </NavigationProvider>
    </ThemeProvider>,
  );
  return { ...utils, nav };
}

afterEach(() => {
  vi.mocked(useIssueDetailModule.useIssueDetail).mockReset();
});

describe('TUI: IssueDetailScreen — carregando', () => {
  it('mostra o spinner enquanto carrega', () => {
    mockState({ status: 'loading' });
    const { lastFrame } = renderDetail();
    expect(lastFrame()).toContain('Carregando');
  });
});

describe('TUI: IssueDetailScreen — sem seleção', () => {
  it('mostra uma mensagem defensiva quando alcançada sem issue selecionada', () => {
    mockState({ status: 'no-selection' });
    const { lastFrame } = renderDetail();
    expect(lastFrame()).toContain('Nenhuma issue selecionada');
  });
});

describe('TUI: IssueDetailScreen — erro de rede', () => {
  it('mostra o banner de erro e o hint de retry', () => {
    mockState({ status: 'error-network', message: 'network unreachable' });
    const { lastFrame } = renderDetail();
    expect(lastFrame()).toContain('network unreachable');
    expect(lastFrame()).toContain('r');
  });

  it('"r" chama retry()', async () => {
    const retry = vi.fn();
    mockState({ status: 'error-network', message: 'network unreachable' }, retry);
    const { stdin } = renderDetail();
    await press(stdin, 'r');
    expect(retry).toHaveBeenCalledOnce();
  });

  it.each(MODIFIERS)('%s+R não tenta de novo: só a letra solta é atalho (#407, #402)', async (_name, modified) => {
    const retry = vi.fn();
    mockState({ status: 'error-network', message: 'network unreachable' }, retry);
    const { stdin } = renderDetail();
    await press(stdin, modified('r'));
    expect(retry).not.toHaveBeenCalled();
  });
});

describe('TUI: IssueDetailScreen — 403', () => {
  it('mostra mensagem específica de permissão', () => {
    mockState({ status: 'error-forbidden', message: 'Sem permissão para ver esta issue nesta instância (403).' });
    const { lastFrame } = renderDetail();
    expect(lastFrame()).toContain('permiss');
    expect(lastFrame()).toContain('403');
  });
});

describe('TUI: IssueDetailScreen — 404', () => {
  it('mostra mensagem específica de issue não encontrada', () => {
    mockState({ status: 'error-not-found', message: 'Issue #123 não encontrada (404).' });
    const { lastFrame } = renderDetail();
    expect(lastFrame()).toContain('não encontrada');
    expect(lastFrame()).toContain('404');
  });
});

describe('TUI: IssueDetailScreen — abandono do re-login', () => {
  it('mostra a mensagem neutra de "auth-aborted" (não o banner de erro)', () => {
    mockState({ status: 'auth-aborted', message: 'Login cancelado.' });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Login cancelado.');
    expect(frame).toContain('r tenta de novo,'); // o rodapé já oferece o retry
    expect(frame.match(/tenta de novo/g)).toHaveLength(1); // #399: sem repetir na mensagem
  });
});

describe('TUI: IssueDetailScreen — render completo (fixture rica)', () => {
  it('mostra id, subject, status/prioridade/autor/assignee/datas como metadados', () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('#123');
    expect(frame).toContain('Login falha com 2FA habilitado');
    expect(frame).toContain('Em andamento');
    expect(frame).toContain('Alta');
    expect(frame).toContain('Ana Autora');
    expect(frame).toContain('Bruno Responsável');
    // Datas no formato do idioma e no fuso local (#392), não o ISO cru.
    expect(frame).toContain(formatDateTime(dateFormats(), RICH_ISSUE.created_on));
    expect(frame).toContain(formatDateTime(dateFormats(), RICH_ISSUE.updated_on));
    expect(frame).not.toContain('2024-01-01T');
  });

  it('mostra o início da descrição e o histórico de journals com autor/data e notas', () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Passo 1: habilitar 2FA.');
    expect(frame).toContain('Usuário 1');
    expect(frame).toContain('Nota de acompanhamento número 1.');
  });

  it('assignee ausente mostra um placeholder, sem quebrar', () => {
    const issue: Issue = { ...RICH_ISSUE };
    delete issue.assigned_to;
    mockState({ status: 'loaded', lookups: {}, issue });
    const { lastFrame } = renderDetail();
    expect(lastFrame()).toContain('—');
  });

  it('"b" volta para a tela anterior (pop) — mesmo padrão de doctor/config', async () => {
    const nav = navMock();
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { stdin } = renderDetail(nav);
    await press(stdin, 'b');
    expect(nav.pop).toHaveBeenCalledOnce();
  });

  it.each(MODIFIERS)('%s+B não volta (#407, #402)', async (_name, modified) => {
    const nav = navMock();
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { stdin } = renderDetail(nav);
    await press(stdin, modified('b'));
    expect(nav.pop).not.toHaveBeenCalled();
  });
});

describe('TUI: IssueDetailScreen — tela de exportação (#33)', () => {
  it('Ctrl+O empilha a tela de exportação quando a issue está carregada (#407)', async () => {
    const nav = navMock();
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { stdin } = renderDetail(nav);
    await press(stdin, ctrl('o'));
    expect(nav.push).toHaveBeenCalledWith('export');
  });

  it.each(['e', 'E', 'o', 'O'])('"%s" sozinho não exporta: com Caps Lock a maiúscula chega igual ao Shift (#392, #407)', async (key) => {
    const nav = navMock();
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { stdin } = renderDetail(nav);
    await press(stdin, key);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('Ctrl+O não faz nada enquanto a issue ainda carrega', async () => {
    const nav = navMock();
    mockState({ status: 'loading' });
    const { stdin } = renderDetail(nav);
    await press(stdin, ctrl('o'));
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('Ctrl+O não faz nada no estado de erro', async () => {
    const nav = navMock();
    mockState({ status: 'error-network', message: 'network unreachable' });
    const { stdin } = renderDetail(nav);
    await press(stdin, ctrl('o'));
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('espelha a issue carregada em ./loaded-issue-context.js para a tela de exportação reusar', async () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });

    function Probe() {
      const { issue } = useLoadedIssue();
      return <>{issue !== undefined ? <Text>{`context-issue:${issue.id}`}</Text> : null}</>;
    }

    const { lastFrame } = render(
      <ThemeProvider>
        <NavigationProvider value={navMock()}>
          <HomeSelectionProvider>
            <LoadedIssueProvider>
              <IssueDetailScreen />
              <Probe />
            </LoadedIssueProvider>
          </HomeSelectionProvider>
        </NavigationProvider>
      </ThemeProvider>,
    );

    await vi.waitFor(() => {
      expect(lastFrame()).toContain('context-issue:123');
    });
  });
});

describe('TUI: IssueDetailScreen — painel de jobs (#34)', () => {
  it('Ctrl+T empilha "jobs" com a issue carregada (#407)', async () => {
    const nav = navMock();
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { stdin } = renderDetail(nav);
    await press(stdin, ctrl('t'));
    expect(nav.push).toHaveBeenCalledWith('jobs');
  });

  it.each(['t', 'T'])('"%s" sozinho não abre os jobs: com Caps Lock o T chega maiúsculo (#392, #407)', async (key) => {
    const nav = navMock();
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { stdin } = renderDetail(nav);
    await press(stdin, key);
    expect(nav.push).not.toHaveBeenCalled();
  });

  it('Ctrl+T empilha "jobs" mesmo enquanto a issue ainda carrega (sem a restrição do Ctrl+O)', async () => {
    const nav = navMock();
    mockState({ status: 'loading' });
    const { stdin } = renderDetail(nav);
    await press(stdin, ctrl('t'));
    expect(nav.push).toHaveBeenCalledWith('jobs');
  });
});

describe('TUI: IssueDetailScreen — viewport rolável (descrição + journals)', () => {
  it('o conteúdo inicial (topo) mostra as primeiras linhas, não as últimas', () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Usuário 1');
    expect(frame).not.toContain('Usuário 8');
  });

  it('rolar para baixo (seta/j) revela conteúdo mais adiante, sem quebrar o layout', async () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { lastFrame, stdin } = renderDetail();
    const before = lastFrame();

    for (let i = 0; i < 6; i += 1) {
      await press(stdin, ARROW_DOWN);
    }

    await vi.waitFor(() => {
      expect(lastFrame()).not.toBe(before);
    });
    // Os metadados fixos (fora da viewport) continuam visíveis — a rolagem
    // não "engoliu" o topo da tela.
    expect(lastFrame()).toContain('#123');
  });

  it('PgDn/PgUp movem a janela em blocos maiores', async () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { lastFrame, stdin } = renderDetail();
    // A janela inicial (24 - 13 de overhead - 1 de rodapé = 10, menos a linha
    // do indicador = 9 de conteúdo) termina dentro do 1º journal — "Usuário 3"
    // só fica visível depois de rolar uma página inteira para baixo.
    expect(lastFrame()).not.toContain('Usuário 3');

    await press(stdin, PAGE_DOWN);
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Usuário 3');
    });

    await press(stdin, PAGE_UP);
    await vi.waitFor(() => {
      expect(lastFrame()).not.toContain('Usuário 3');
    });
    expect(lastFrame()).toContain('Usuário 1');
  });

  it('não rola além do início (limite de topo): repetir "k" no topo não muda o frame', async () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { lastFrame, stdin } = renderDetail();
    const before = lastFrame();
    await press(stdin, 'k');
    await press(stdin, 'k');
    await press(stdin, PAGE_UP);
    expect(lastFrame()).toBe(before);
  });

  it('não rola além do fim (limite de fundo): PgDn repetido estabiliza no final sem quebrar', async () => {
    mockState({ status: 'loaded', lookups: {}, issue: RICH_ISSUE });
    const { lastFrame, stdin } = renderDetail();

    for (let i = 0; i < 10; i += 1) {
      await press(stdin, PAGE_DOWN);
    }
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('Usuário 8');
    });
    const atBottom = lastFrame();
    await expect(press(stdin, PAGE_DOWN)).resolves.toBeUndefined();
    expect(lastFrame()).toBe(atBottom);
  });
});

/** Fixture enxuta (sem journals, sem descrição) — a seção de anexos fica visível sem rolar. */
function issueWithAttachments(attachments: Attachment[]): Issue {
  const issue: Issue = { ...RICH_ISSUE, journals: [], attachments };
  delete issue.description;
  return issue;
}

describe('TUI: IssueDetailScreen — anexos (#32)', () => {
  it('issue sem anexos: seção mostra "(nenhum)", sem quebrar', () => {
    mockState({ status: 'loaded', lookups: {}, issue: issueWithAttachments([]) });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('Anexos');
    expect(frame).toContain('(nenhum)');
  });

  it('anexo de texto (content_type text/*) mostra nome, tamanho e badge "texto"', () => {
    mockState({
      status: 'loaded',
      lookups: {},
      issue: issueWithAttachments([
        {
          id: 1,
          filename: 'notas.txt',
          filesize: 999,
          content_type: 'text/plain',
          created_on: '2024-01-01T10:00:00Z',
          content_url: 'https://example.test/attachments/1',
        },
      ]),
    });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('notas.txt');
    expect(frame).toContain('999B');
    expect(frame).toContain('text/plain');
    expect(frame).toContain('texto');
  });

  it('anexo EXTRAÍVEL (ex.: imagem) mostra badge "pendente" (há extrator; #190)', () => {
    mockState({
      status: 'loaded',
      lookups: {},
      issue: issueWithAttachments([
        {
          id: 2,
          filename: 'foto.png',
          filesize: 1536,
          content_type: 'image/png',
          created_on: '2024-01-01T10:00:00Z',
          content_url: 'https://example.test/attachments/2',
        },
      ]),
    });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('foto.png');
    expect(frame).toContain('1.5KB');
    expect(frame).toContain('image/png');
    expect(frame).toContain('pendente');
  });

  it('anexo SEM extrator (ex.: .doc binário) mostra badge "não suportado"', () => {
    mockState({
      status: 'loaded',
      lookups: {},
      issue: issueWithAttachments([
        {
          id: 3,
          filename: 'antigo.doc',
          filesize: 2048,
          content_type: 'application/msword',
          created_on: '2024-01-01T10:00:00Z',
          content_url: 'https://example.test/attachments/3',
        },
      ]),
    });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('antigo.doc');
    expect(frame).toContain('não suportado');
  });

  it('anexo sem content_type mostra badge "pendente" e placeholder de tipo', () => {
    mockState({
      status: 'loaded',
      lookups: {},
      issue: issueWithAttachments([
        {
          id: 3,
          filename: 'arquivo-sem-tipo',
          filesize: 2 * 1024 * 1024,
          created_on: '2024-01-01T10:00:00Z',
          content_url: 'https://example.test/attachments/3',
        },
      ]),
    });
    const { lastFrame } = renderDetail();
    const frame = lastFrame() ?? '';
    expect(frame).toContain('arquivo-sem-tipo');
    expect(frame).toContain('2MB');
    expect(frame).toContain('pendente');
  });

  it('múltiplos anexos com status distintos renderizam todos, sem bloquear a navegação', async () => {
    const nav = navMock();
    mockState({
      status: 'loaded',
      lookups: {},
      issue: issueWithAttachments([
        {
          id: 1,
          filename: 'notas.txt',
          filesize: 999,
          content_type: 'text/plain',
          created_on: '2024-01-01T10:00:00Z',
          content_url: 'https://example.test/attachments/1',
        },
        {
          id: 2,
          filename: 'foto.png',
          filesize: 1536,
          content_type: 'image/png',
          created_on: '2024-01-01T10:00:00Z',
          content_url: 'https://example.test/attachments/2',
        },
      ]),
    });
    const { lastFrame, stdin } = renderDetail(nav);
    const frame = lastFrame() ?? '';
    expect(frame).toContain('notas.txt');
    expect(frame).toContain('foto.png');

    // "b" continua funcionando normalmente — anexos nunca bloqueiam navegação.
    await press(stdin, 'b');
    expect(nav.pop).toHaveBeenCalledOnce();
  });

  it('anexos longos continuam dentro da viewport rolável — PgDn revela anexos mais adiante', async () => {
    const manyAttachments: Attachment[] = Array.from({ length: 20 }, (_unused, index) => ({
      id: index + 1,
      filename: `anexo-${index + 1}.txt`,
      filesize: 100,
      content_type: 'text/plain',
      created_on: '2024-01-01T10:00:00Z',
      content_url: `https://example.test/attachments/${index + 1}`,
    }));
    mockState({ status: 'loaded', lookups: {}, issue: issueWithAttachments(manyAttachments) });
    const { lastFrame, stdin } = renderDetail();

    expect(lastFrame()).not.toContain('anexo-20.txt');

    for (let i = 0; i < 4; i += 1) {
      await press(stdin, PAGE_DOWN);
    }

    await vi.waitFor(() => {
      expect(lastFrame()).toContain('anexo-20.txt');
    });
    // Metadados fixos continuam visíveis — scroll não quebrou o layout.
    expect(lastFrame()).toContain('#123');
  });
});

describe('TUI: IssueDetailScreen — linha vazia de nota (#389)', () => {
  it('ocupa uma linha da viewport, como a da descrição', () => {
    mockState({
      status: 'loaded',
      issue: { ...RICH_ISSUE, description: 'x', journals: [{ id: 1, created_on: '2024-01-03T10:00:00Z', notes: 'acima\n\nabaixo', details: [] }] },
      lookups: {},
    });
    const lines = (renderDetail().lastFrame() ?? '').split('\n');
    const above = lines.findIndex((line) => line.includes('acima'));
    expect(lines.findIndex((line) => line.includes('abaixo')) - above).toBe(2);
  });
});
