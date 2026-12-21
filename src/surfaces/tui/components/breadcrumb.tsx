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
 * tela. {@link fitBreadcrumb} encurta o caminho antes de renderizar; o
 * `truncate-end` só segura larguras em que nem as reticências cabem.
 */
import { Box, Text } from 'ink';
import type { ReactNode } from 'react';

import { glyphs } from '../glyphs.js';
import { useTerminalWidth } from '../hooks/use-terminal-width.js';
import { SCREENS, type ScreenName } from '../screen.js';
import { symbols } from '../symbols.js';
import { useTheme } from '../theme.js';
import { wrapLine } from '../wrap.js';

export interface BreadcrumbProps {
  /** Pilha de telas navegadas (base -> topo) — o topo é a tela atual. */
  stack: readonly ScreenName[];
}

/** Colunas fora do caminho: moldura da aplicação (2) e `paddingX` do breadcrumb (2). */
const WIDTH_OVERHEAD = 4;
/** Separador entre os títulos (` › `). */
const SEPARATOR = ` ${symbols.pointerSmall} `;

/**
 * Corta `title` em até `max` colunas no limite de palavra, terminando com a
 * reticência (`Detalhe da…`, não `Detalhe da i…`). Palavra maior que o espaço é
 * cortada à força, como no `wrapLine`.
 */
function cutTitle(title: string, max: number, ellipsis: string): string {
  if (title.length <= max) return title;
  if (max <= ellipsis.length) return ellipsis;
  return `${wrapLine(title, max - ellipsis.length)[0]!.trimEnd()}${ellipsis}`;
}

/**
 * Encaixa o caminho em `width` colunas (#402). A tela atual é sempre a última a perder espaço.
 *
 * 1. Títulos de um mesmo grupo não repetem o prefixo: `Onboarding › URL` seguido de
 *    `Onboarding › Modo` vira `Onboarding › URL › Modo`.
 * 2. Os ancestrais mais antigos colapsam num único `…`, preservando o pai e a tela atual.
 * 3. O pai é cortado no limite de palavra, e só então a tela atual: primeiro até
 *    1 letra + reticência, depois até só a reticência.
 *
 * @param titles - Títulos da pilha (base -> topo).
 * @param width - Colunas disponíveis para o caminho.
 * @param ellipsis - Marcador de corte (`…`, ou `...` em ASCII).
 * @param separator - Separador entre os títulos, também o que divide um título de grupo.
 * @returns Os segmentos a mostrar; o último é a tela atual.
 * @example
 * fitBreadcrumb(['Início', 'Minhas issues', 'Detalhe da issue'], 36, '…', ' › ');
 * // ['…', 'Minhas issues', 'Detalhe da issue']
 */
export function fitBreadcrumb(
  titles: readonly string[],
  width: number,
  ellipsis: string,
  separator: string,
): string[] {
  const segments: string[] = [];
  let previousGroup = '';
  for (const title of titles) {
    const parts = title.split(separator);
    const group = parts.slice(0, -1).join(separator);
    segments.push(...(group !== '' && group === previousGroup ? parts.slice(-1) : parts));
    previousGroup = group;
  }

  const length = (list: readonly string[]): number =>
    list.reduce((sum, segment) => sum + segment.length, 0) + separator.length * (list.length - 1);

  for (let collapsed = 0; collapsed <= segments.length - 2; collapsed += 1) {
    const candidate = collapsed === 0 ? segments : [ellipsis, ...segments.slice(collapsed)];
    if (length(candidate) <= width) return candidate;
  }

  const fitted = segments.length > 2 ? [ellipsis, ...segments.slice(-2)] : segments;
  let excess = length(fitted) - width;
  const shrinkable = fitted.length > 1 ? [fitted.length - 2, fitted.length - 1] : [0];
  for (const floor of [ellipsis.length + 1, ellipsis.length]) {
    for (const index of shrinkable) {
      if (excess <= 0) break;
      const title = fitted[index]!;
      const cut = cutTitle(title, Math.max(floor, title.length - excess), ellipsis);
      excess -= title.length - cut.length;
      fitted[index] = cut;
    }
  }
  return fitted;
}

/** Breadcrumb fixo no topo do app: título da tela atual em destaque, caminho anterior discreto. */
export function Breadcrumb({ stack }: BreadcrumbProps) {
  const theme = useTheme();
  const segments: ReactNode[] = [];
  const titles = fitBreadcrumb(
    stack.map((name) => SCREENS[name].title),
    useTerminalWidth() - WIDTH_OVERHEAD,
    glyphs.ellipsis,
    SEPARATOR,
  );
  const lastIndex = titles.length - 1; // pelo caminho, não pela pilha: um título de grupo vira 2 segmentos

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
