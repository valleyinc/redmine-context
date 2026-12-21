/**
 * Breadcrumb fixo da TUI (M2-04) — reflete a PILHA de telas do roteador
 * (`../navigation.tsx`) como "Início › Atalhos". Primeiro componente
 * compartilhado da TUI (`components/`): puramente apresentacional — recebe
 * a pilha via prop em vez de ler o contexto de navegação diretamente, para
 * poder ser testado isolado (sem `NavigationProvider`, só `ThemeProvider`).
 *
 * Estética: tela atual em `primary` (negrito), telas anteriores em `muted`,
 * separadas pelo símbolo de navegação de `../symbols.ts` (nunca hardcoded);
 * uma borda inferior discreta em `theme.border` fecha a barra sem competir
 * com o conteúdo da tela abaixo.
 *
 * Sempre UMA linha (#402): deixado ao Ink, o caminho quebrava em 2 a 40 colunas
 * e cortava letras (`Iníci ›Minhas issue ›Detalhe da`), roubando uma linha da
 * tela. {@link fitBreadcrumb} encurta os títulos antes de renderizar; o
 * `truncate-end` só segura larguras em que nem as reticências cabem.
 */
import { Box, Text } from 'ink';
import type { ReactNode } from 'react';

import { glyphs } from '../glyphs.js';
import { useTerminalWidth } from '../hooks/use-terminal-width.js';
import { SCREENS, type ScreenName } from '../screen.js';
import { symbols } from '../symbols.js';
import { useTheme } from '../theme.js';

export interface BreadcrumbProps {
  /** Pilha de telas navegadas (base -> topo) — o topo é a tela atual. */
  stack: readonly ScreenName[];
}

/** Colunas fora do caminho: moldura da aplicação (2) e `paddingX` do breadcrumb (2). */
const WIDTH_OVERHEAD = 4;
/** Separador entre os títulos (` › `). */
const SEPARATOR = ` ${symbols.pointerSmall} `;

/**
 * Encaixa o caminho em `width` colunas (#402), cortando cada título pelo fim e
 * do mais antigo para o atual: o título da tela atual é o último a encolher.
 *
 * Primeiro cada título desce até 1 letra + reticência; se ainda não couber,
 * até só a reticência. O espaço antes da reticência sai (`Detalhe da…`).
 *
 * @param titles - Títulos da pilha (base -> topo).
 * @param width - Colunas disponíveis para o caminho.
 * @param ellipsis - Marcador de corte (`…`, ou `...` em ASCII).
 * @param separatorWidth - Largura do separador entre dois títulos.
 * @returns Os títulos, cortados só o necessário.
 * @example
 * fitBreadcrumb(['Início', 'Minhas issues', 'Detalhe da issue'], 36, '…', 3);
 * // ['I…', 'Minhas issu…', 'Detalhe da issue']
 */
export function fitBreadcrumb(
  titles: readonly string[],
  width: number,
  ellipsis: string,
  separatorWidth: number,
): string[] {
  const fitted = [...titles];
  let excess = fitted.reduce((sum, title) => sum + title.length, 0) + separatorWidth * (fitted.length - 1) - width;

  for (const floor of [ellipsis.length + 1, ellipsis.length]) {
    for (let index = 0; index < fitted.length && excess > 0; index += 1) {
      const title = fitted[index]!;
      const target = Math.max(floor, title.length - excess);
      if (target >= title.length) continue;
      const cut = `${title.slice(0, Math.max(0, target - ellipsis.length)).trimEnd()}${ellipsis}`;
      excess -= title.length - cut.length;
      fitted[index] = cut;
    }
  }
  return fitted;
}

/** Breadcrumb fixo no topo do app: título da tela atual em destaque, caminho anterior discreto. */
export function Breadcrumb({ stack }: BreadcrumbProps) {
  const theme = useTheme();
  const lastIndex = stack.length - 1;
  const segments: ReactNode[] = [];
  const titles = fitBreadcrumb(
    stack.map((name) => SCREENS[name].title),
    useTerminalWidth() - WIDTH_OVERHEAD,
    glyphs.ellipsis,
    SEPARATOR.length,
  );

  titles.forEach((title, index) => {
    const isCurrent = index === lastIndex;

    if (index > 0) {
      segments.push(
        <Text key={`separator-${index}`} color={theme.muted}>
          {SEPARATOR}
        </Text>,
      );
    }

    segments.push(
      <Text key={`title-${index}`} color={isCurrent ? theme.primary : theme.muted}>
        {title}
      </Text>,
    );
  });

  return (
    <Box
      paddingX={1}
      marginBottom={1}
      borderStyle="single"
      borderTop={false}
      borderLeft={false}
      borderRight={false}
      borderBottomColor={theme.border}
    >
      <Text wrap="truncate-end">{segments}</Text>
    </Box>
  );
}
