/**
 * Tela home da TUI (M2-06, #29): "minhas issues" (`assigned_to_id=me`) via o
 * core, com seleção por teclado (`../hooks/use-list-navigation.js`) e os 4
 * estados visuais exigidos pela AC — carregando (`Spinner`), vazio, erro de
 * rede (banner `theme.danger` + tecla `r` para tentar de novo) e 403
 * (mensagem específica de permissão). Vira o destino pós-onboarding (ver
 * `onboarding/success.tsx`, que faz `resetTo('home')`) e o Enter da
 * `welcome.tsx` quando já há credencial salva na cascata.
 *
 * A busca em si vive em `../hooks/use-my-issues.js` (deps injetáveis,
 * fronteira do core via `../../../index.js`) — esta tela só formata os
 * estados. `Enter` sobre a issue selecionada empilha `issue-detail`
 * (`./issue-detail.js`, detalhe real desde a #31).
 *
 * Fix do review do PR #120: `useMyIssues` agora envolve a busca com
 * `useAuthGuard` (#36) — 401 relogina e retoma a busca sozinho (o estado
 * fica `loading` até lá, nenhuma tela nova aqui). Se o re-login for
 * abandonado (Esc), o hook expõe o 5º estado `auth-aborted` (neutro, não um
 * erro) — renderizado aqui igual aos banners de erro, com o mesmo `r` de
 * retry.
 *
 * M2-07 (#30) acrescenta a busca/filtros inline: `/` abre um `TextInput`
 * QUANDO a home está ativa; `f` abre o seletor de status com a busca FECHADA (badge no
 * cabeçalho); Esc fecha a busca sem refetch, interceptado via
 * `../hooks/use-escape-interceptor.ts` para não desempilhar a home.
 *
 * #31 (detalhe) acrescenta `./home-selection.js`: a tela é DESMONTADA ao
 * empilhar `issue-detail`, então seleção (`selectedIndex` + issue escolhida)
 * vive num contexto acima da pilha (padrão do `OnboardingProvider`) — ver o
 * JSDoc de `./home-selection.js`.
 *
 * M2-16 (#39): o subject de cada linha é truncado (`../truncate.js`) com um
 * orçamento de largura CALCULADO por linha (`../hooks/use-terminal-width.js`
 * menos o espaço fixo de ponteiro/`#id`/badge de status, ver
 * `fixedRowOverhead` abaixo) — sem isso, um subject comprido sobrepõe o badge
 * de status da mesma linha em terminais estreitos (o Ink não reflui `<Text>`
 * IRMÃS dentro de um `<Box>` em linha; ver o JSDoc de `../truncate.ts`).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Text, useInput, type Key } from 'ink';

import { ShortcutFooter, shortcutFooterRows, type ShortcutPair } from '../components/shortcut-footer.js';
import { WrappedText } from '../components/wrapped-text.js';
import { Spinner } from '../components/spinner.js';
import { TextInput } from '../components/text-input.js';
import { glyphs } from '../glyphs.js';
import { useEscapeInterceptor } from '../hooks/use-escape-interceptor.js';
import { isTyping } from '../hooks/use-typing-guard.js';
import { listWindow } from '../list-window.js';
import { statusFilterLabel, useStatusOptions } from '../hooks/use-status-options.js';
import { useIssueSearch, type SearchStatusFilter } from '../hooks/use-issue-search.js';
import { useListNavigation } from '../hooks/use-list-navigation.js';
import { useMyIssues, type MyIssue } from '../hooks/use-my-issues.js';
import { useTerminalHeight, useTerminalWidth } from '../hooks/use-terminal-width.js';
import { useNavigation } from '../navigation.js';
import { statusColor, statusFilterColor } from '../status-color.js';
import { hasModifier } from '../shortcut-key.js';
import { symbols } from '../symbols.js';
import { useTheme } from '../theme.js';
import { terminalLine, type SearchListItem } from '../../../index.js';
import { truncate } from '../truncate.js';
import { cutAtWord, leadingPhrase, wrapLine } from '../wrap.js';
import { useHomeSelection } from './home-selection.js';

/** Largura mínima garantida ao subject, mesmo em terminais muito estreitos. */
const MIN_SUBJECT_WIDTH = 8;

// Nit do review #120: referência ESTÁVEL para os estados sem lista — um
// literal `[]` inline em cada render seria recriado a cada chamada,
// invalidando memoizações a jusante (`useListNavigation`) sem necessidade.
const EMPTY_ISSUES: MyIssue[] = [];

/**
 * Linhas ocupadas fora da lista NESTA tela: breadcrumb 3 (texto, borda e margem),
 * `paddingY` 2, cabeçalho 1, margem 1, margem do rodapé 1 e a 1ª linha do rodapé.
 * A moldura da aplicação não entra: o shell já entrega a altura sem ela (ver
 * `TerminalHeightProvider` em `../app.tsx`). O rodapé quebrado e o contador
 * `1-N de M` entram à parte, na conta da `listHeight` (#402).
 */
const LIST_OVERHEAD_ROWS = 9;
/** Piso da janela da lista (terminais muito baixos). */
const LIST_MIN_HEIGHT = 5;

const HEADER_TITLE = 'Minhas issues';
const HEADER_HINTS = `  / busca ${glyphs.middleDot} f filtro ${glyphs.middleDot} Ctrl+T jobs`; // os 2 espaços iniciais separam da contagem
/** Rodapé da home: cada par tecla + verbo é uma unidade; a linha só quebra entre pares (#392). */
const FOOTER_SHORTCUTS: ReadonlyArray<ShortcutPair> = [
  [`${glyphs.arrowUp}/${glyphs.arrowDown}`, 'navega,'],
  [`${glyphs.arrowLeft}/${glyphs.arrowRight}`, 'página,'],
  ['Enter', 'abre,'],
  ['/', 'busca,'],
  ['f', 'filtro,'],
  ['Ctrl+T', 'jobs,'],
  ['Esc', 'volta.'],
];
/** Rodapé com a busca aberta: o filtro já é explicado na dica acima da lista (#399). */
const SEARCH_FOOTER_SHORTCUTS: ReadonlyArray<ShortcutPair> = [
  ['Esc', 'fecha a busca,'],
  [`${glyphs.arrowUp}/${glyphs.arrowDown}`, 'navega,'],
  ['Enter', 'abre.'],
];
/** Dica sob os erros e o login cancelado da lista, colada à mensagem. */
const RETRY_SHORTCUT: ReadonlyArray<ShortcutPair> = [['r', 'tenta de novo.']];
const SEARCH_LABEL = 'Buscar: '; // com o espaço que o separa do campo
const SEARCH_PLACEHOLDER = `digite para buscar${glyphs.ellipsis}`; // o campo não pede mais que ele + o cursor
/** Colunas fora do cabeçalho: moldura da aplicação (2) e `paddingX` da tela (2). */
const HEADER_WIDTH_OVERHEAD = 4;

/**
 * Encaixa o cabeçalho da home em UMA linha (#392).
 *
 * Título e contagem não encolhem (abaixo de ~38 colunas o `truncate-end` do `<Text>` corta o que
 * sobrar). Quando falta espaço, as dicas saem inteiras
 * primeiro; se ainda faltar, o rótulo do status é cortado no limite de palavra,
 * dentro dos colchetes. Antes, cada parte era um `<Text>` irmão e o Ink as
 * sobrepunha em 60 colunas (`Minhas issue [Abertas · 1 issu`).
 *
 * @param width - Colunas úteis da linha.
 * @param label - Rótulo do filtro de status.
 * @param count - Contagem já formatada (` · 12 issues`), ou `''` enquanto carrega.
 * @param hints - Dicas de atalho, ou `''` quando não se aplicam.
 * @returns O rótulo a mostrar e as dicas, se couberem.
 * @example
 * fitHeader(56, 'Aguardando validação do cliente', ' · 120 issues', HEADER_HINTS);
 * // { label: 'Aguardando validação do…', hints: '' }
 */
function fitHeader(width: number, label: string, count: string, hints: string): { label: string; hints: string } {
  const fixed = HEADER_TITLE.length + 3 + count.length; // " [" + "]"
  if (fixed + label.length + hints.length <= width) return { label, hints };
  const room = width - fixed;
  if (label.length <= room) return { label, hints: '' };
  return { label: wrapLine(label, Math.max(1, room - glyphs.ellipsis.length))[0] + glyphs.ellipsis, hints: '' };
}

const SEARCH_FIELD_MIN = 16; // piso do campo da busca: 15 de texto + 1 de cursor (#402)
const BADGE_FRAME = 3; // ` [` e `]` em volta do filtro na linha da busca

/**
 * Divide a linha da busca entre o campo e o filtro (#402): o campo tem
 * prioridade, e o filtro cede. Ele é cortado no limite de palavra, como no
 * cabeçalho, e sai da linha quando não sobra espaço: o cabeçalho logo acima já
 * mostra o filtro atual.
 *
 * @param width - Colunas úteis da linha, depois do rótulo `Buscar: `.
 * @param placeholderWidth - Largura do placeholder; o campo não pede mais que ela + o cursor.
 * @param label - Rótulo do filtro de status.
 * @returns A largura do campo e o rótulo do filtro, ou `''` para escondê-lo.
 * @example
 * fitSearchLine(28, 19, 'Aguardando validação do cliente'); // { field: 16, label: 'Aguardan…' }
 */
export function fitSearchLine(width: number, placeholderWidth: number, label: string): { field: number; label: string } {
  const fieldMax = Math.min(width, placeholderWidth + 1);
  const field = Math.min(fieldMax, Math.max(SEARCH_FIELD_MIN, width - label.length - BADGE_FRAME));
  const room = width - field - BADGE_FRAME;
  if (room >= label.length) return { field, label };
  const cut = cutAtWord(label, room, glyphs.ellipsis);
  if (cut.length - glyphs.ellipsis.length < leadingPhrase(label).length) return { field: fieldMax, label: '' }; // nem a 1ª palavra (sem contar preposição) cabe: sai da linha e devolve o espaço ao campo
  return { field: Math.min(fieldMax, width - cut.length - BADGE_FRAME), label: cut }; // o que o corte liberou volta ao campo
}

/** Colunas da linha da lista fora do id, do assunto e do status: moldura 2, `paddingX` 2, ponteiro 2, `#` e espaço 2, ` [` e `]` 3. */
const ROW_FIXED_COLUMNS = 11;

/**
 * Divide a linha da lista entre assunto, status e responsável (M2-16, #39; #402).
 *
 * A largura é a do terminal inteiro, com a moldura: sem descontá-la, cada item
 * passava 2 colunas e quebrava numa linha extra (achado M1). O assunto é o que se
 * lê primeiro: fica com pelo menos metade do espaço, nunca menos que
 * {@link MIN_SUBJECT_WIDTH}, e o status longo cede antes, no limite de palavra
 * (`[Aguardando…]`), sem cortar no meio da 1ª palavra enquanto o assunto tiver o
 * piso. O responsável (só nos resultados da busca) fica com no máximo metade do
 * que sobra, e sai da linha quando isso não chega ao piso.
 *
 * @param width - Colunas do terminal.
 * @param id - Id da issue.
 * @param status - Nome do status.
 * @param assignee - Responsável; `''` na lista, que não o mostra.
 * @param assigneeMax - Largura do responsável igual para a lista inteira ({@link searchAssigneeMax}); sem ela, decide a linha.
 * @returns Largura do assunto e os textos de status e responsável já cortados.
 * @example
 * fitRow(50, 71200, 'Aguardando validação do cliente'); // { subject: 23, status: 'Aguardando…', assignee: '' }
 */
export function fitRow(
  width: number,
  id: number,
  status: string,
  assignee = '',
  assigneeMax?: number,
): { subject: number; status: string; assignee: string } {
  const room = width - ROW_FIXED_COLUMNS - String(id).length; // assunto + status (+ responsável)
  const subjectMin = Math.max(MIN_SUBJECT_WIDTH, Math.ceil(room / 2));
  const firstWord = `${leadingPhrase(status)}${glyphs.ellipsis}`; // o menor corte que ainda diz o status: `Em andamento…`, não `Em…`
  const statusMax = Math.max(room - subjectMin, room - firstWord.length >= MIN_SUBJECT_WIDTH ? firstWord.length : 0);
  const statusFit = status.length <= room - subjectMin ? status : cutAtWord(status, statusMax, glyphs.ellipsis);
  const rest = room - statusFit.length; // assunto (+ espaço + responsável)
  const whoMax = assigneeMax ?? Math.floor(rest / 2) - 1; // o responsável fica com no máximo a outra metade
  const who = assignee !== '' && whoMax >= MIN_SUBJECT_WIDTH ? cutAtWord(assignee, whoMax, glyphs.ellipsis) : '';
  return { subject: Math.max(1, rest - (who === '' ? 0 : who.length + 1)), status: statusFit, assignee: who };
}

/**
 * Largura do responsável nos resultados da busca, a mesma em todas as linhas (#402, m2 do designer):
 * decidida linha a linha, o mesmo nome saía inteiro, cortado ou sumia na mesma lista. Vale a linha
 * mais apertada (a do status mais longo).
 */
export function searchAssigneeMax(width: number, items: readonly SearchListItem[]): number {
  if (items.length === 0) return 0; // sem resultados, Math.min() daria Infinity
  return Math.min(...items.map((item) => Math.floor(fitRow(width, item.id, item.status).subject / 2) - 1));
}

/**
 * Uma linha de RESULTADO DE BUSCA.
 *
 * Espelha o layout do {@link IssueRow} (id · assunto · status), mas a partir do
 * item estruturado da busca — sem passar pelo Markdown do bundle, que traria as
 * fences `<untrusted-content>` para a tela.
 */
function SearchResultRow({ item, selected, assigneeMax }: { item: SearchListItem; selected: boolean; assigneeMax: number }) {
  const theme = useTheme();
  const row = fitRow(useTerminalWidth(), item.id, item.status, item.assignee, assigneeMax);
  return (
    // UM <Text> por linha, com `truncate-end` de rede de segurança: quebrada, a linha empurrava a lista para fora (#402).
    <Text wrap="truncate-end">
      <Text color={theme.primary}>{selected ? `${symbols.pointerSmall} ` : '  '}</Text>
      <Text color={theme.muted}>#{item.id} </Text>
      <Text {...(selected ? { color: theme.primary } : {})}>
        {truncate(item.subject ?? '(sem assunto)', row.subject)}
      </Text>
      <Text color={statusColor(theme, item.status)}> [{row.status}]</Text>
      {row.assignee !== '' ? <Text color={theme.muted}> {row.assignee}</Text> : null}
    </Text>
  );
}

/** Uma linha da lista: `#id` em `theme.muted`, subject truncado ao orçamento de largura, badge de status. */
function IssueRow({ issue, selected }: { issue: MyIssue; selected: boolean }) {
  const theme = useTheme();
  const row = fitRow(useTerminalWidth(), issue.id, issue.statusName);
  return (
    // Mesmo padrão do SearchResultRow: um <Text> com `truncate-end` (#402).
    <Text wrap="truncate-end">
      <Text color={theme.primary}>{selected ? `${symbols.pointerSmall} ` : '  '}</Text>
      <Text color={theme.muted}>#{issue.id} </Text>
      {/* SEGURANÇA de contraste (#190): em alguns terminais (ex.: Terminal.app do
          macOS) o atributo BOLD (SGR 1) ignora o fg truecolor e renderiza "preto",
          ilegível sobre o bg escuro do OSC. Por isso a seleção NÃO usa bold — só a
          cor `theme.primary` + a setinha (`symbols.pointerSmall`) a destacam. O
          não-selecionado mantém a cor de texto padrão. */}
      <Text {...(selected ? { color: theme.primary } : {})}>
        {truncate(issue.subject, row.subject)}{' '}
      </Text>
      <Text color={statusColor(theme, issue.statusName)}>[{row.status}]</Text>
    </Text>
  );
}

/** Tela home: lista "minhas issues", `↑/↓`/`j`/`k` navegam, `Enter` abre o detalhe. */
export function HomeScreen() {
  const theme = useTheme();
  const { push } = useNavigation();
  // #31: índice preservado entre remounts + registro de qual issue foi aberta
  // (ver o JSDoc do módulo e de `./home-selection.js`).
  const { selectedIndex: persistedIndex, setSelectedIndex: persistIndex, setSelectedIssueId } =
    useHomeSelection();

  // --- Busca/filtros inline (M2-07, #30) ---
  const [isSearching, setIsSearching] = useState(false);
  const [query, setQuery] = useState('');
  // Default ABERTAS, não "todas": a home é a lista de trabalho. Com `all` o
  // Redmine devolve o histórico inteiro (centenas de fechadas), que estoura a
  // tela e enterra o que importa — era o default implícito antes do filtro
  // chegar à lista (a API omite fechadas quando `status_id` não é enviado).
  const [statusFilter, setStatusFilter] = useState<SearchStatusFilter>('open');
  // Seletor de status (#30, revisto): `f` abre uma LISTA em vez de ciclar às
  // cegas — a instância tem uma dezena de status e o usuário não tem como
  // adivinhar qual vem a seguir num ciclo.
  const [isPickingStatus, setIsPickingStatus] = useState(false);
  const statusOptions = useStatusOptions();
  const [statusIndex, setStatusIndex] = useState(0);
  // Seleção dentro dos RESULTADOS da busca: achar o chamado e não conseguir
  // abrir é o mesmo que não ter achado. As setas não são texto, então navegam
  // os resultados enquanto o campo continua recebendo letras.
  const [searchIndex, setSearchIndex] = useState(0);
  const searchIndexRef = useRef(searchIndex);
  searchIndexRef.current = searchIndex;
  // O filtro só vai para a BUSCA quando ela está aberta: com ela fechada, quem
  // aplica o status é a lista (abaixo), e passar o filtro aqui dispararia um
  // request cujo resultado nunca é renderizado — dois GETs por `f` em vez de um.
  const search = useIssueSearch(query, isSearching ? statusFilter : 'all');
  // O filtro rápido (`f`) precisa valer para a LISTA visível — antes ele só
  // alimentava a busca, cujos resultados só aparecem com a busca ABERTA, então
  // trocar o status não mudava nada na tela.
  const { state, retry } = useMyIssues({ statusFilter });

  // Handler ESTÁVEL: `search.clear` é a única dependência mutável (mas já é
  // estável por construção, ver `use-issue-search.ts`) — fecha a busca e
  // restaura os 3 estados neutros de uma vez (query/filtro/hook de busca).
  const closeSearch = useCallback(() => {
    setIsSearching(false);
    setQuery('');
    // O filtro de status NÃO é resetado: desde que ele governa a LISTA (e não
    // só a busca), zerá-lo aqui desfazia uma escolha que o usuário fez ANTES de
    // abrir a busca — `f`, depois `/`, depois `Esc` devolvia [Todas].
    search.clear();
  }, [search.clear]);
  // Desvia o Esc GLOBAL (`../app.tsx`) enquanto a busca está aberta — sem
  // isso, Esc desempilharia a home inteira em vez de só fechar a busca.
  // Resultado novo, cursor no topo: manter o índice de uma busca anterior faria
  // o Enter abrir uma issue que não é a que está sob o cursor.
  useEffect(() => {
    setSearchIndex(0);
    searchIndexRef.current = 0;
  }, [query, statusFilter]);

  useEscapeInterceptor(isSearching, closeSearch);
  const closeStatusPicker = useCallback(() => setIsPickingStatus(false), []);
  useEscapeInterceptor(isPickingStatus, closeStatusPicker);

  const issues = state.status === 'loaded' ? state.issues : EMPTY_ISSUES;
  // Altura da lista: o terminal menos a moldura, breadcrumb, cabeçalho, contador
  // e rodapé. A lista rola DENTRO dessa janela em vez de empurrar o resto da
  // tela para fora — e a mesma altura é o salto de uma página.
  const terminalWidth = useTerminalWidth();
  const footerRows = shortcutFooterRows(isSearching ? SEARCH_FOOTER_SHORTCUTS : FOOTER_SHORTCUTS, terminalWidth - HEADER_WIDTH_OVERHEAD);
  const listRoom = useTerminalHeight() - LIST_OVERHEAD_ROWS - (footerRows - 1); // quebrado, o rodapé cede linhas da lista (#402)
  const listHeight = Math.max(LIST_MIN_HEIGHT, issues.length > listRoom ? listRoom - 1 : listRoom); // e o contador "1-N de M" também

  // Handlers ESTÁVEIS (useCallback + refs, padrão do repo): identidade nova a
  // cada render des/re-subscreve o useInput e pode perder uma tecla rápida.
  const pushRef = useRef(push);
  pushRef.current = push;
  const setSelectedIssueIdRef = useRef(setSelectedIssueId);
  setSelectedIssueIdRef.current = setSelectedIssueId;
  const handleSelect = useCallback((index: number) => {
    const issue = issues[index];
    if (issue !== undefined) {
      setSelectedIssueIdRef.current(issue.id);
      pushRef.current('issue-detail');
    }
  }, [issues]);
  // #30: navegação desligada com a busca aberta; #31: cursor semeado com a
  // última posição persistida (sobrevive ao unmount via home-selection).
  const { selectedIndex } = useListNavigation(issues.length, {
    onSelect: handleSelect,
    // Também desligada com o SELETOR DE STATUS aberto: o Ink entrega a tecla a
    // todos os handlers, então o Enter que aplica o filtro abria a issue
    // selecionada por baixo, ao mesmo tempo.
    isActive: !isSearching && !isPickingStatus,
    initialIndex: persistedIndex,
    // Uma página = uma tela da janela visível (ver ../list-window.ts).
    pageSize: listHeight,
  });

  // Espelha `selectedIndex` ao contexto — a cópia externa sobrevive ao
  // unmount desta tela (ver ./home-selection.js).
  const persistIndexRef = useRef(persistIndex);
  persistIndexRef.current = persistIndex;
  useEffect(() => {
    persistIndexRef.current(selectedIndex);
  }, [selectedIndex]);

  const retryRef = useRef(retry);
  retryRef.current = retry;
  const statusRef = useRef(state.status);
  statusRef.current = state.status;
  const isSearchingRef = useRef(isSearching);
  isSearchingRef.current = isSearching;
  const isPickingStatusRef = useRef(isPickingStatus);
  isPickingStatusRef.current = isPickingStatus;
  const optionsRef = useRef(statusOptions);
  optionsRef.current = statusOptions;
  const statusIndexRef = useRef(statusIndex);
  statusIndexRef.current = statusIndex;
  const filterRef = useRef(statusFilter);
  filterRef.current = statusFilter;
  const searchItemsRef = useRef<readonly SearchListItem[]>([]);
  searchItemsRef.current = search.state.status === 'loaded' ? search.state.items : [];
  const handleRetryInput = useCallback((input: string, key: Key) => {
    // M2-07 (#30): "r" digitado como texto de busca não deve disparar retry.
    if (isSearchingRef.current || hasModifier(key)) return;
    if (
      input === 'r' &&
      (statusRef.current === 'error-network' ||
        statusRef.current === 'error-forbidden' ||
        // Fix do review #120: abandono do re-login (Esc) também tem retry.
        statusRef.current === 'auth-aborted')
    ) {
      retryRef.current();
    }
  }, []);
  useInput(handleRetryInput);

  // "/" abre a busca; "f" abre o seletor de status. Ambos só FORA de campo de
  // texto: com a busca aberta toda letra pertence à query (buscar "workflow"
  // exige digitar "f") — ver ../hooks/use-typing-guard.ts.
  const handleSearchControlInput = useCallback((input: string, key: Key) => {
    if (isPickingStatusRef.current || hasModifier(key)) return;
    if (input === '/' && !isTyping()) {
      setIsSearching(true);
      return;
    }
    if (input === 'f' && !isTyping()) {
      // Abre já posicionado no filtro atual, para o usuário ver onde está.
      const start = Math.max(0, optionsRef.current.findIndex((o) => o.value === filterRef.current));
      statusIndexRef.current = start;
      setStatusIndex(start);
      setIsPickingStatus(true);
    }
  }, []);
  useInput(handleSearchControlInput);

  // Navegação do seletor de status.
  const handleStatusPickerInput = useCallback(
    (input: string, key: Key) => {
      if (!isPickingStatusRef.current) return;
      const total = optionsRef.current.length;
      // A ref avança JUNTO com o estado: sincronizá-la só no render faz o
      // `Enter` logo após um `j`/`k` ler o índice ANTIGO (o React ainda não
      // commitou) e aplicar o filtro errado — mesmo defeito que o TextInput
      // tinha ao perder teclas digitadas rápido.
      const move = (delta: number): void => {
        const next = (statusIndexRef.current + delta + total) % total;
        statusIndexRef.current = next;
        setStatusIndex(next);
      };
      if (key.upArrow || (input === 'k' && !hasModifier(key))) {
        move(-1);
        return;
      }
      if (key.downArrow || (input === 'j' && !hasModifier(key))) {
        move(1);
        return;
      }
      if (key.return) {
        const picked = optionsRef.current[statusIndexRef.current];
        if (picked !== undefined) setStatusFilter(picked.value);
        setIsPickingStatus(false);
      }
    },
    [],
  );
  useInput(handleStatusPickerInput);

  // Navegação dos RESULTADOS da busca (setas + Enter). O campo de texto ignora
  // setas e Enter, então não há disputa: as letras seguem indo para a query.
  const handleSearchResultsInput = useCallback(
    (_input: string, key: { upArrow: boolean; downArrow: boolean; return: boolean }) => {
      const items = searchItemsRef.current;
      if (!isSearchingRef.current || items.length === 0) return;
      if (key.upArrow) {
        setSearchIndex((i) => (i - 1 + items.length) % items.length);
        return;
      }
      if (key.downArrow) {
        setSearchIndex((i) => (i + 1) % items.length);
        return;
      }
      if (key.return) {
        const picked = items[searchIndexRef.current];
        if (picked !== undefined) {
          setSelectedIssueIdRef.current(picked.id);
          pushRef.current('issue-detail');
        }
      }
    },
    [],
  );
  useInput(handleSearchResultsInput);

  // #34 (M2-11): Ctrl+T abre o painel de jobs da sessão (`./jobs.js`) — só fora
  // da busca (mesma guarda de "/"/"f" acima) e do seletor de status. Ctrl, e não
  // maiúscula: com Caps Lock o `T` chegava igual ao Shift e disparava por engano (#392, #407).
  const handleJobsShortcut = useCallback((input: string, key: Key) => {
    if (key.ctrl && input === 't' && !isTyping() && !isPickingStatusRef.current) {
      pushRef.current('jobs');
    }
  }, []);
  useInput(handleJobsShortcut);

  const listWindow_ = listWindow(issues.length, selectedIndex, listHeight);

  const searchState = search.state;
  const statusLabel = statusFilterLabel(statusOptions, statusFilter);
  const messageWidth = terminalWidth - HEADER_WIDTH_OVERHEAD; // erros e avisos quebrados aqui, sem espaço no início da continuação (#402)
  const resultsAssigneeMax = search.state.status === 'loaded' ? searchAssigneeMax(terminalWidth, search.state.items) : 0; // uma largura para a lista toda
  const searchLine = fitSearchLine(terminalWidth - HEADER_WIDTH_OVERHEAD - SEARCH_LABEL.length, SEARCH_PLACEHOLDER.length, statusLabel);
  const headerCount =
    state.status === 'loaded' ? ` ${glyphs.middleDot} ${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}` : '';
  const header = fitHeader(
    terminalWidth - HEADER_WIDTH_OVERHEAD,
    statusLabel,
    headerCount,
    !isSearching && !isPickingStatus ? HEADER_HINTS : '',
  );

  return (
    <Box flexGrow={1} flexDirection="column" paddingX={1} paddingY={1}>
      {/* UM <Text> com cores aninhadas: <Text> irmãos numa linha se sobrepõem
          quando a soma passa da largura. A contagem é o SINAL de que o filtro foi
          aplicado: sem ela, trocar para um status que devolve o mesmo conjunto
          parecia não fazer nada. */}
      <Text color={theme.primary} wrap="truncate-end">
        {HEADER_TITLE}{' '}
        <Text color={statusFilterColor(theme, statusFilter, statusLabel)}>[{header.label}]</Text>
        <Text color={theme.muted}>{headerCount}{header.hints}</Text>
      </Text>

      {isPickingStatus ? (
        <Box marginTop={1} flexDirection="column">
          <Text color={theme.primary}>Filtrar por status</Text>
          {statusOptions.map((option, i) => {
            const selected = i === statusIndex;
            const current = option.value === statusFilter;
            // Divisor entre os AGREGADOS do Redmine e os status da instância:
            // sem ele, "Fechadas" (agregado) e "Fechada" (status) ficam coladas
            // e parecem duplicata.
            const firstConcrete = typeof option.value === 'number' && typeof statusOptions[i - 1]?.value !== 'number';
            return (
              <Box key={String(option.value)} flexDirection="column">
                {firstConcrete ? (
                  <Text color={theme.border}>{`  ${glyphs.horizontalRule.repeat(18)}`}</Text>
                ) : null}
              <Box>
                <Text color={selected ? theme.primary : theme.muted}>
                  {selected ? symbols.pointer : ' '}{' '}
                </Text>
                <Text color={statusFilterColor(theme, option.value, option.label)}>
                  {option.label}
                </Text>
                {current ? <Text color={theme.muted}> {symbols.tick} atual</Text> : null}
              </Box>
              </Box>
            );
          })}
          <Box marginTop={1}>
            <Text color={theme.muted}>
              <Text color={theme.accent}>{`${glyphs.arrowUp}/${glyphs.arrowDown}`}</Text> escolhe{' '}
              {glyphs.middleDot} <Text color={theme.accent}>Enter</Text> aplica {glyphs.middleDot}{' '}
              <Text color={theme.accent}>Esc</Text> cancela
            </Text>
          </Box>
        </Box>
      ) : null}

      {isSearching ? (
        <Box marginTop={1} flexDirection="column">
          <Box>
            {/* Rótulo que não encolhe: o Ink comia o espaço antes do campo, ou cortava o rótulo (#402). */}
            <Box flexShrink={0}>
              <Text color={theme.primary}>{SEARCH_LABEL}</Text>
            </Box>
            <TextInput
              value={query}
              onChange={setQuery}
              placeholder={SEARCH_PLACEHOLDER}
              isActive={isSearching}
              // Com teto: sem ele, o campo quebrava e o cursor caía sozinho na linha de baixo (#402).
              maxWidth={searchLine.field}
            />
            {searchLine.label !== '' ? (
              <Text color={statusFilterColor(theme, statusFilter, statusLabel)}>
                {' '}
                [{searchLine.label}]
              </Text>
            ) : null}
          </Box>

          {searchState.status === 'idle' ? (
            <Box marginTop={1}>
              <Text color={theme.muted}>
                Digite para buscar. <Text color={theme.accent}>f</Text> filtra com a busca fechada.
              </Text>
            </Box>
          ) : null}

          {searchState.status === 'loading' ? (
            <Box marginTop={1}>
              <Text>
                <Spinner /> Buscando{glyphs.ellipsis}
              </Text>
            </Box>
          ) : null}

          {searchState.status === 'loaded' ? (
            <Box marginTop={1} flexDirection="column">
              {searchState.degraded ? (
                <Text color={theme.warning}>
                  {symbols.warning} {terminalLine(searchState.warnings.join(' '))}
                </Text>
              ) : null}
              {/* Renderiza os itens ESTRUTURADOS, não o Markdown do bundle: o
                  `content` carrega fences `<untrusted-content>` — marcação
                  anti prompt-injection destinada ao LLM, que na interface é só
                  ruído para quem lê. */}
              {searchState.items.length === 0 ? (
                <Text color={theme.muted}>nenhuma issue encontrada</Text>
              ) : (
                searchState.items.map((item, index) => (
                  <SearchResultRow
                    key={item.id}
                    item={item}
                    selected={index === searchIndex}
                    assigneeMax={resultsAssigneeMax}
                  />
                ))
              )}
            </Box>
          ) : null}

          {searchState.status === 'error-network' || searchState.status === 'error-forbidden' ? (
            <Box marginTop={1}>
              <WrappedText marker={symbols.cross} text={searchState.message} width={messageWidth} color={theme.danger} />
            </Box>
          ) : null}

          {searchState.status === 'auth-aborted' ? (
            <Box marginTop={1}>
              <WrappedText text={searchState.message} width={messageWidth} color={theme.muted} />
            </Box>
          ) : null}
        </Box>
      ) : (
        <>
          {state.status === 'loading' ? (
            <Box marginTop={1}>
              <Text>
                <Spinner /> Carregando issues{glyphs.ellipsis}
              </Text>
            </Box>
          ) : null}

          {state.status === 'empty' ? (
            <Box marginTop={1}>
              <Text color={theme.muted}>nenhuma issue atribuída</Text>
            </Box>
          ) : null}

          {state.status === 'error-network' ? (
            <Box marginTop={1} flexDirection="column">
              <WrappedText marker={symbols.cross} text={`Falha ao carregar suas issues: ${state.message}`} width={messageWidth} color={theme.danger} />
              <ShortcutFooter pairs={RETRY_SHORTCUT} marginTop={0} />
            </Box>
          ) : null}

          {state.status === 'error-forbidden' ? (
            <Box marginTop={1} flexDirection="column">
              <WrappedText marker={symbols.cross} text={state.message} width={messageWidth} color={theme.danger} />
              <ShortcutFooter pairs={RETRY_SHORTCUT} marginTop={0} />
            </Box>
          ) : null}

          {state.status === 'auth-aborted' ? (
            // Fix do review #120: estado NEUTRO (abandono consciente do re-login,
            // Esc) — `theme.muted`, não `theme.danger` (não é uma falha).
            <Box marginTop={1} flexDirection="column">
              <WrappedText text={state.message} width={messageWidth} color={theme.muted} />
              <ShortcutFooter pairs={RETRY_SHORTCUT} marginTop={0} />
            </Box>
          ) : null}

          {state.status === 'loaded' ? (
            <Box marginTop={1} flexDirection="column">
              {/* Janela que ACOMPANHA o cursor: renderizar a lista inteira
                  estourava a altura do terminal com centenas de itens — o
                  rodapé saía da tela e o cursor, no topo, sumia. */}
              {state.issues.slice(listWindow_.start, listWindow_.end).map((issue, index) => (
                <IssueRow
                  key={issue.id}
                  issue={issue}
                  selected={listWindow_.start + index === selectedIndex}
                />
              ))}
              {state.issues.length > listWindow_.end - listWindow_.start ? (
                <Text color={theme.muted}>
                  {`  ${listWindow_.start + 1}-${listWindow_.end} de ${state.issues.length}`}
                  {listWindow_.start > 0 ? ` ${glyphs.arrowUp}` : ''}
                  {listWindow_.end < state.issues.length ? ` ${glyphs.arrowDown}` : ''}
                </Text>
              ) : null}
            </Box>
          ) : null}
        </>
      )}

      {/* Espaçador: ancora os atalhos no RODAPÉ (estilo nano/nvim/tmux). */}
      <Box flexGrow={1} />
      <ShortcutFooter pairs={isSearching ? SEARCH_FOOTER_SHORTCUTS : FOOTER_SHORTCUTS} />
    </Box>
  );
}
