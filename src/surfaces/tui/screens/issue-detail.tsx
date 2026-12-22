/**
 * Tela de detalhe de issue (#31) — substitui o placeholder mínimo da #29.
 *
 * Carrega a issue completa via `../hooks/use-issue-detail.js`
 * (`getIssue`+`normalizeIssue` do core, DIRETO — sem passar pelo bundle
 * Markdown/JSON, que é o formato de saída da CLI/MCP, não o modelo em
 * memória que esta tela precisa para paginar/rolar o conteúdo). A issue a
 * buscar vem de `./home-selection.js` (`selectedIssueId`, escrito pela home
 * ao empilhar esta tela — ver o JSDoc daquele módulo para o porquê de um
 * contexto compartilhado em vez de props).
 *
 * Layout: metadados (status/prioridade/autor/responsável/datas) FIXOS no
 * topo — nunca rolam — e descrição + histórico de journals dentro de um
 * `../components/scroll-view.tsx` (viewport de altura fixa,
 * `j`/`k`/setas/PgUp/PgDn), para que a tela não quebre o layout mesmo com uma
 * issue com dezenas de journals.
 *
 * `Esc` (atalho global, `../app.tsx`) desempilha normalmente — a home é
 * remontada, mas `selectedIndex` é preservado via `./home-selection.js`
 * (documentado ali). `b` é o atalho local, mesmo padrão de
 * `doctor.tsx`/`config.tsx`.
 *
 * 401 é responsabilidade de `useAuthGuard`, já embutido em
 * `use-issue-detail.js` (mandatório, M2-13/#36) — esta tela só formata o
 * estado `auth-aborted` (neutro) igual aos demais banners de erro.
 *
 * Anexos (#32): seção "Anexos" ao FIM do mesmo `ScrollView` — nome, tamanho
 * humanizado (`../format-file-size.js`) e badge de status
 * (`../attachment-status.js`); mesma rolagem, sem bloquear navegação.
 *
 * Ctrl+O (issue carregada) empilha a tela de exportação (#33, `./export.js`):
 * a issue normalizada é espelhada em `./loaded-issue-context.js` para a
 * exportação REUSAR a issue em memória (ver JSDoc daquele módulo).
 *
 * Texto do Redmine (#389): a tela desenha uma CÓPIA limpa (`../terminal-view.js`:
 * `terminalIssue` e `terminalView`)
 * da issue e dos lookups, feita uma vez por carga. A limpeza não fica no hook
 * porque a issue do hook é a mesma que o export reusa, e o bundle tem de sair
 * igual ao da CLI e do MCP, byte a byte. Todo desenho recebe a cópia; a issue
 * crua só segue para `setIssue`.
 */
import { Box, Text, useInput } from 'ink';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';

import { dateFormats, formatDateTime } from '../../../i18n/dates.js';
import { journalDetailLabel, journalDetailValue } from '../../../index.js';
import type { Attachment, DetailLookups, Issue } from '../../../index.js';
import {
  attachmentStatusColor,
  attachmentStatusLabel,
  deriveAttachmentExtractionStatus,
} from '../attachment-status.js';
import { ShortcutFooter, shortcutFooterRows, type ShortcutPair } from '../components/shortcut-footer.js';
import { Spinner } from '../components/spinner.js';
import { ScrollView } from '../components/scroll-view.js';
import { WrappedText } from '../components/wrapped-text.js';
import { glyphs } from '../glyphs.js';
import { humanizeFileSize } from '../format-file-size.js';
import { useIssueDetail } from '../hooks/use-issue-detail.js';
import { useTerminalHeight, useTerminalWidth } from '../hooks/use-terminal-width.js';
import { useNavigation } from '../navigation.js';
import { hasModifier } from '../shortcut-key.js';
import { statusColor } from '../status-color.js';
import { symbols } from '../symbols.js';
import { terminalIssue, terminalView } from '../terminal-view.js';
import { useTheme, type Theme } from '../theme.js';
import { truncate } from '../truncate.js';
import { cutAtWord, wrapLine, wrapText } from '../wrap.js';
import { useHomeSelection } from './home-selection.js';
import { useLoadedIssue } from './loaded-issue-context.js';

/**
 * Overhead de linhas FORA da viewport de descrição: breadcrumb, título, meta,
 * rodapé e paddings DESTA tela.
 *
 * A moldura da aplicação não entra na conta: o shell já entrega a altura sem
 * ela (`TerminalHeightProvider` em `../app.tsx`). Contar a menos faz o viewport
 * pedir mais linhas do que cabem — o conteúdo transborda e o Ink, que redesenha
 * por diff, sobrescreve linhas já impressas.
 *
 * Conta: breadcrumb 3 (texto, borda e margem; o texto é sempre 1 linha, #402),
 * `paddingY` 2, título 1, margem 1, meta 4, margem 1 e a margem do rodapé 1.
 * Entram à parte: as linhas do rodapé, pela largura (`shortcutFooterRows`; em
 * terminal estreito ele quebra em 2, #399), e as linhas a mais do assunto e da
 * meta empilhada (#402). O indicador do `ScrollView` fica dentro da altura dele (#399).
 */
const CONTENT_OVERHEAD_ROWS = 13;
/**
 * Piso da viewport, só para terminais muito baixos: abaixo dele o frame passa da tela.
 * Era 6 e agia já num terminal de 24 linhas a 40 colunas, onde a conta dá 5 (#402).
 * Menor terminal em que o detalhe cabe inteiro a 40 colunas: 22 linhas (20 sem a
 * moldura), +1 por linha extra do assunto, no máximo +2.
 */
const CONTENT_MIN_HEIGHT = 3;

/**
 * Colunas consumidas fora do texto: moldura da aplicação (2), padding da tela
 * (2) e uma folga de 2.
 *
 * A folga existe porque errar para MENOS é pior que perder duas colunas: uma
 * linha larga demais seria truncada com `…` bem no fim (ou, sem o truncate,
 * quebrada pelo Ink, furando a conta do viewport).
 */
const CONTENT_WIDTH_OVERHEAD = 6;
/** Piso da largura de texto (terminais muito estreitos). */
const CONTENT_MIN_WIDTH = 20;
/** Colunas fora do rodapé: moldura da aplicação (2) e `paddingX` da tela (2). */
const FOOTER_WIDTH_OVERHEAD = 4;

/** Corte de cada lado de uma alteração de journal (ver `buildContentRows`). */
const DETAIL_VALUE_WIDTH = 40;

/** Formatadores de data da tela: fuso do sistema, montados uma vez (#392). */
const DATE_FORMATS = dateFormats();
/** Largura de "Criada 01/01/2024 07:00 · Atualizada 02/01/2024 15:30": abaixo dela, o bloco de metadados empilha. */
const DATES_ONE_LINE_WIDTH = 53;
/** Coluna de rótulo do bloco empilhado: "Responsável " (#399). */
const META_LABEL_WIDTH = 12;

/** Placeholder discreto para campos ausentes (assignee, autor/data de journal, old/new value). ASCII no Windows legado (#84). */
const EMPTY_PLACEHOLDER = glyphs.emptyPlaceholder;

/**
 * Autor/responsável e datas cabem, cada um, numa linha (#399)?
 *
 * Um booleano para o bloco todo: ou os dois pares de cada linha ficam lado a
 * lado, ou os quatro empilham com os rótulos em coluna. A largura é medida em
 * code points, como em `../wrap.ts`.
 */
function metaFitsOneLine(issue: Issue, width: number): boolean {
  const people = `Autor ${issue.author.name} ${glyphs.middleDot} Responsável ${issue.assigned_to?.name ?? EMPTY_PLACEHOLDER}`;
  return width >= DATES_ONE_LINE_WIDTH && [...people].length <= width;
}

/**
 * Metadados fixos no topo: id/subject, status/prioridade, autor/responsável, datas.
 *
 * Cada linha é um `<Text>` só (#392, #399; o status e a prioridade, #402): eram
 * `<Text>` irmãos numa linha, que o Ink sobrepunha em 60 colunas. Sem espaço, os quatro pares empilham com os
 * rótulos numa coluna de 12 e o valor longo é cortado com reticências, para cada
 * par continuar sendo uma linha (o orçamento da viewport conta com isso).
 */
function IssueMeta({
  issue,
  theme,
  width,
  oneLine,
  subjectLines,
}: {
  issue: Issue;
  theme: Theme;
  width: number;
  oneLine: boolean;
  subjectLines: readonly string[]; // `#id assunto` já quebrado: cada linha a mais sai da viewport (#402)
}) {
  const author = issue.author.name;
  const assignee = issue.assigned_to?.name ?? EMPTY_PLACEHOLDER;
  const created = formatDateTime(DATE_FORMATS, issue.created_on);
  const updated = formatDateTime(DATE_FORMATS, issue.updated_on);
  const separator = ` ${glyphs.middleDot} `;
  return (
    <Box flexDirection="column">
      {subjectLines.map((line, index) => (
        <Text key={index} color={theme.primary}>
          {line}
        </Text>
      ))}
      {/* Uma <Text> só, com o status cortado para caber com a prioridade: <Text> irmãos quebravam fora da conta (#402). */}
      <Text wrap="truncate-end">
        <Text color={statusColor(theme, issue.status.name)}>[{cutAtWord(issue.status.name, width - 3 - issue.priority.name.length, glyphs.ellipsis)}]</Text>{' '}
        <Text color={theme.accent}>{issue.priority.name}</Text>
      </Text>
      {/* Rótulos em muted; os valores, sem cor, ficam no texto padrão da paleta (OSC 10). */}
      {oneLine ? (
        <>
          <Text>
            <Text color={theme.muted}>Autor </Text>{author}
            <Text color={theme.muted}>{separator}Responsável </Text>{assignee}
          </Text>
          <Text>
            <Text color={theme.muted}>Criada </Text>{created}
            <Text color={theme.muted}>{separator}Atualizada </Text>{updated}
          </Text>
        </>
      ) : (
        ([
          ['Autor', author],
          ['Responsável', assignee],
          ['Criada', created],
          ['Atualizada', updated],
        ] as const).map(([label, value]) => (
          <Text key={label}>
            <Text color={theme.muted}>{label.padEnd(META_LABEL_WIDTH)}</Text>
            {truncate(value, width - META_LABEL_WIDTH)}
          </Text>
        ))
      )}
    </Box>
  );
}

/** Constrói a linha de um único anexo: nome (texto derivado, puro) · tamanho humanizado · content_type · badge de status. */
function buildAttachmentRow(attachment: Attachment, theme: Theme): ReactNode {
  const status = deriveAttachmentExtractionStatus(attachment);
  return (
    <Text key={`attachment-${attachment.id}`} wrap="truncate">
      {attachment.filename}{' '}
      <Text color={theme.muted}>
        ({humanizeFileSize(attachment.filesize)} {glyphs.middleDot} {attachment.content_type ?? EMPTY_PLACEHOLDER})
      </Text>{' '}
      <Text color={attachmentStatusColor(theme, status)}>
        [{attachmentStatusLabel(status)}]
      </Text>
    </Text>
  );
}

/** Constrói as linhas da seção de anexos (após os journals): cabeçalho + 1 linha por anexo, ou "(nenhum)". */
function buildAttachmentRows(issue: Issue, theme: Theme): ReactNode[] {
  const rows: ReactNode[] = [
    <Text color={theme.primary} key="attachments-header">
      Anexos
    </Text>,
  ];
  if (issue.attachments.length === 0) {
    rows.push(
      <Text color={theme.muted} key="attachments-empty">
        (nenhum)
      </Text>,
    );
  } else {
    issue.attachments.forEach((attachment) => {
      rows.push(buildAttachmentRow(attachment, theme));
    });
  }
  return rows;
}

/** Constrói as linhas da viewport rolável: bloco de descrição + histórico cronológico de journals. */
function buildContentRows(
  issue: Issue,
  theme: Theme,
  width: number,
  lookups?: DetailLookups,
): ReactNode[] {
  const rows: ReactNode[] = [];

  rows.push(
    <Text color={theme.primary} key="desc-header">
      Descrição
    </Text>,
  );
  if (issue.description === undefined || issue.description === '') {
    rows.push(
      <Text color={theme.muted} key="desc-empty">
        (sem descrição)
      </Text>,
    );
  } else {
    // Quebra na largura ANTES de virar item: o ScrollView conta itens como
    // linhas de tela, e um parágrafo longo (o caso comum de um chamado) faria o
    // Ink quebrá-lo sozinho em várias, estourando o viewport.
    wrapText(issue.description, width).forEach((line, index) => {
      rows.push(
        <Text key={`desc-${index}`} wrap="truncate">
          {line.length > 0 ? line : ' '}
        </Text>,
      );
    });
  }
  rows.push(<Text key="desc-spacer"> </Text>);

  rows.push(
    <Text color={theme.primary} key="journals-header">
      Histórico
    </Text>,
  );
  if (issue.journals.length === 0) {
    rows.push(
      <Text color={theme.muted} key="journals-empty">
        (nenhuma atualização registrada)
      </Text>,
    );
  } else {
    // Cronológico: preserva a ordem já entregue por `getIssue`/`normalizeIssue`.
    issue.journals.forEach((journal) => {
      rows.push(
        <Text color={theme.muted} key={`journal-${journal.id}-head`} wrap="truncate">
          {journal.user?.name ?? EMPTY_PLACEHOLDER} {glyphs.middleDot} {formatDateTime(DATE_FORMATS, journal.created_on)}
        </Text>,
      );
      if (journal.notes !== undefined && journal.notes !== '') {
        wrapText(journal.notes, width).forEach((line, index) => {
          rows.push(
            <Text key={`journal-${journal.id}-note-${index}`} wrap="truncate">
              {line.length > 0 ? line : ' '}
            </Text>,
          );
        });
      }
      // Details resumidos: `campo: antigo → novo`, sempre em muted. Rótulos e
      // ids vêm da MESMA semântica do bundle (`journalDetailLabel`/`Value` do
      // core) — sem ela a tela mostrava o cru do Redmine (`status_id: 12 → 7`,
      // custom field pelo id). Só `text` importa aqui: esta tela é interface, não
      // prompt.
      journal.details.forEach((detail, index) => {
        const label = journalDetailLabel(detail, issue).text;
        // Valores de campo TEXTO (descrição/assunto) trazem o conteúdo inteiro:
        // editar a descrição guarda os dois textos completos na alteração. No
        // histórico interessa O QUE mudou, não o texto todo — o valor completo
        // está no bundle, para o LLM. Sem o corte, uma linha de centenas de
        // caracteres fura a conta do viewport (1 item = 1 linha de tela).
        const short = (part: string): string => truncate(part, DETAIL_VALUE_WIDTH);
        const from = short(
          journalDetailValue(detail, detail.old_value, issue, lookups)?.text ?? EMPTY_PLACEHOLDER,
        );
        const to = short(
          journalDetailValue(detail, detail.new_value, issue, lookups)?.text ?? EMPTY_PLACEHOLDER,
        );
        rows.push(
          <Text color={theme.muted} key={`journal-${journal.id}-detail-${index}`} wrap="truncate">
            {'  '}
            {label}: {from} {symbols.arrowRight} {to}
          </Text>,
        );
      });
      rows.push(<Text key={`journal-${journal.id}-spacer`}> </Text>);
    });
  }

  rows.push(<Text key="journals-attachments-spacer"> </Text>);
  // Anexos (#32) SEMPRE por último — após journals, dentro do mesmo ScrollView.
  rows.push(...buildAttachmentRows(issue, theme));

  return rows;
}

/** Atalhos do rodapé desta tela, no padrão `tecla verbo, …, b volta.` (sem "Pressione", #392). */
function footerPairs(showRetry: boolean, showExport: boolean): ShortcutPair[] {
  const pairs: ShortcutPair[] = [];
  if (showRetry) pairs.push(['r', 'tenta de novo,']);
  if (showExport) pairs.push(['Ctrl+O', 'exporta,']);
  pairs.push(['Ctrl+T', 'jobs,'], ['b', 'volta.']);
  return pairs;
}

const SUBJECT_MAX_ROWS = 3; // teto do assunto: o Redmine aceita 255 caracteres, e sem teto a viewport some (#402)

/**
 * Quebra `#id assunto` por palavra em até {@link SUBJECT_MAX_ROWS} linhas; a última
 * termina com reticência quando sobra texto. O assunto inteiro segue no export.
 *
 * @param subject - `#id assunto`, já na visão sanitizada para o terminal.
 * @param width - Colunas do texto.
 * @returns As linhas a mostrar.
 * @example
 * subjectRows('#7 Revisar contrato do fornecedor', 12); // ['#7 Revisar', 'contrato do', 'fornecedor']
 */
export function subjectRows(subject: string, width: number): string[] {
  const rows = wrapLine(subject, width);
  if (rows.length <= SUBJECT_MAX_ROWS) return rows;
  const kept = `${rows[SUBJECT_MAX_ROWS - 1]} ${rows[SUBJECT_MAX_ROWS]}`; // passa da largura: o corte por palavra decide o que fica com a reticência
  return [...rows.slice(0, SUBJECT_MAX_ROWS - 1), cutAtWord(kept, width, glyphs.ellipsis)];
}

/**
 * Tela de detalhe: metadados fixos + descrição/journals em viewport rolável.
 * `b` (ou `Esc`, atalho global) volta para a home — `selectedIndex` da lista
 * é preservado via `./home-selection.js`.
 */
export function IssueDetailScreen() {
  const { pop, push } = useNavigation();
  const theme = useTheme();
  const { selectedIssueId } = useHomeSelection();
  const { state, retry } = useIssueDetail(selectedIssueId);
  const { setIssue } = useLoadedIssue();
  // Largura útil do texto: o terminal menos a moldura da aplicação (2 colunas)
  // e o padding desta tela (2). Sem descontar, o parágrafo encosta na borda e o
  // Ink o requebra — o mesmo estouro que o wrap existe para evitar.
  const terminalWidth = useTerminalWidth();
  const contentWidth = Math.max(CONTENT_MIN_WIDTH, terminalWidth - CONTENT_WIDTH_OVERHEAD);
  const terminalHeight = useTerminalHeight();
  // Cópia limpa para o terminal (#389): percorre a issue inteira, então sai uma vez por carga, e não a cada tecla de rolagem.
  const view = useMemo(
    () => (state.status === 'loaded' ? { issue: terminalIssue(state.issue), lookups: terminalView(state.lookups) } : undefined),
    [state],
  );
  const metaOneLine = view === undefined || metaFitsOneLine(view.issue, contentWidth);
  // Viewport de descrição CRESCE com o terminal (#190) — só rola quando o conteúdo
  // passa da tela de verdade, em vez de uma janelinha fixa com espaço vazio embaixo.
  // Assunto comprido quebra em várias linhas: as que passam de 1 saem da viewport (#402).
  const subjectLines = view === undefined ? [] : subjectRows(`#${view.issue.id} ${view.issue.subject}`, contentWidth);
  const metaRows = (metaOneLine ? 0 : 2) + Math.max(0, subjectLines.length - 1); // empilhado, o bloco ganha 2 linhas e a viewport as cede
  const canRetry =
    state.status === 'error-network' ||
    state.status === 'error-forbidden' ||
    state.status === 'error-not-found' ||
    state.status === 'auth-aborted';
  const footer = footerPairs(canRetry, state.status === 'loaded');
  const footerRows = shortcutFooterRows(footer, terminalWidth - FOOTER_WIDTH_OVERHEAD); // quebrado, o rodapé também cede linhas da viewport
  const contentHeight = Math.max(CONTENT_MIN_HEIGHT, terminalHeight - CONTENT_OVERHEAD_ROWS - metaRows - footerRows);
  // Linhas quebradas do conteúdo: o wrap percorre a issue inteira, então só refaz quando muda a carga, o tema ou a largura.
  const contentRows = useMemo(
    () => (view === undefined ? [] : buildContentRows(view.issue, theme, contentWidth, view.lookups)),
    [view, theme, contentWidth],
  );

  // Espelha a issue carregada no contexto leve consumido por `./export.js`
  // (#33) — ver o JSDoc do módulo e de `./loaded-issue-context.js` para a
  // escolha de reuso em memória em vez de refetch.
  const setIssueRef = useRef(setIssue);
  setIssueRef.current = setIssue;
  useEffect(() => {
    if (state.status === 'loaded') {
      setIssueRef.current(state.issue);
    }
  }, [state]);

  useInput((input, key) => {
    // Ctrl, e não maiúscula: a maiúscula disparava com Caps Lock (#407).
    if (key.ctrl && input === 'o' && state.status === 'loaded') {
      push('export');
      return;
    }
    // #34 (M2-11): Ctrl+T abre o painel de jobs da sessão (`./jobs.js`) — em
    // qualquer estado (loading/erro/loaded), sem restrição, ao contrário de
    // Ctrl+O (exportar), que só faz sentido com a issue já carregada.
    if (key.ctrl && input === 't') {
      push('jobs');
      return;
    }
    if (hasModifier(key)) return;
    if (input === 'b') {
      pop();
      return;
    }
    if (input === 'r' && canRetry) {
      retry();
    }
  });

  return (
    <Box flexGrow={1} flexDirection="column" paddingX={1} paddingY={1}>
      <Text color={theme.primary}>
        Detalhe da issue
      </Text>

      {state.status === 'no-selection' ? (
        <Box marginTop={1}>
          <Text color={theme.muted}>Nenhuma issue selecionada.</Text>
        </Box>
      ) : null}

      {state.status === 'loading' ? (
        <Box marginTop={1}>
          <Text>
            <Spinner /> Carregando issue{glyphs.ellipsis}
          </Text>
        </Box>
      ) : null}

      {/* Erros quebrados aqui, uma <Text> por linha: deixados ao Ink, a continuação começava com espaço (#402). */}
      {state.status === 'error-network' ? (
        <Box marginTop={1}>
          <WrappedText marker={symbols.cross} text={`Falha ao carregar a issue: ${state.message}`} width={contentWidth} color={theme.danger} />
        </Box>
      ) : null}

      {state.status === 'error-forbidden' || state.status === 'error-not-found' ? (
        <Box marginTop={1}>
          <WrappedText marker={symbols.cross} text={state.message} width={contentWidth} color={theme.danger} />
        </Box>
      ) : null}

      {state.status === 'auth-aborted' ? (
        <Box marginTop={1}>
          <WrappedText text={state.message} width={contentWidth} color={theme.muted} />
        </Box>
      ) : null}

      {view !== undefined ? (
        <Box marginTop={1} flexDirection="column">
          <IssueMeta issue={view.issue} theme={theme} width={contentWidth} oneLine={metaOneLine} subjectLines={subjectLines} />
          <Box marginTop={1}>
            <ScrollView
            lines={contentRows}
            height={contentHeight}
          />
          </Box>
        </Box>
      ) : null}

      {/* Espaçador: empurra os atalhos para o RODAPÉ (estilo nano/nvim/tmux). */}
      <Box flexGrow={1} />
      <ShortcutFooter pairs={footer} />
    </Box>
  );
}
