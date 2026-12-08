/**
 * Rodapé de atalhos no padrão `tecla verbo, …` (#399), compartilhado pelas telas.
 *
 * Cada par tecla + verbo é um `<Text>` próprio dentro de um `<Box>` com
 * `flexWrap`: a linha só quebra ENTRE pares. Com a frase num `<Text>` só, o Ink
 * quebrava por palavra e separava a tecla do verbo (`Esc` no fim de uma linha,
 * `fecha a busca` na outra) ou começava a linha seguinte com espaço (#392). A
 * pontuação vai no verbo (`'navega,'`, `'volta.'`), então quem chama escreve a
 * frase como ela aparece.
 *
 * Tecla em `accent`, verbo em `muted`, via tema.
 */
import { Box, Text } from 'ink';

import { useTheme } from '../theme.js';

/** Um atalho: a tecla e o verbo já com a pontuação (`['b', 'volta.']`). */
export type ShortcutPair = readonly [key: string, verb: string];

/**
 * Quantas linhas o {@link ShortcutFooter} ocupa em `width` colunas, sem a margem.
 *
 * Simula a quebra do componente: cada par mede `tecla verbo` (code points, como
 * em `../wrap.ts`), os pares de uma linha somam 1 de gap entre si e a linha
 * quebra quando o próximo par não cabe. Fica aqui para a conta das telas não
 * divergir do desenho (#399). Um par sozinho maior que a largura conta 1 linha.
 *
 * @param pairs - Os mesmos pares passados ao componente.
 * @param width - Largura útil do rodapé, em colunas.
 * @returns O número de linhas (no mínimo 1).
 * @example
 * shortcutFooterRows([['Shift+T', 'jobs,'], ['b', 'volta.']], 20); // 2
 */
export function shortcutFooterRows(pairs: ReadonlyArray<ShortcutPair>, width: number): number {
  let rows = 1;
  let used = 0; // colunas já ocupadas na linha atual
  for (const [key, verb] of pairs) {
    const pairWidth = [...key].length + 1 + [...verb].length;
    if (used > 0 && used + 1 + pairWidth > width) {
      rows += 1;
      used = 0;
    }
    used += (used > 0 ? 1 : 0) + pairWidth;
  }
  return rows;
}

/**
 * Desenha os pares de atalho, quebrando a linha só entre eles.
 *
 * @param pairs - Pares tecla + verbo, na ordem da frase. A tecla é a `key` do React: não repita.
 * @param marginTop - Linhas em branco acima (1 nos rodapés, 0 colado a uma mensagem).
 * @example
 * <ShortcutFooter pairs={[['Enter', 'confirma,'], ['Esc', 'volta.']]} />
 */
export function ShortcutFooter({ pairs, marginTop = 1 }: { pairs: ReadonlyArray<ShortcutPair>; marginTop?: number }) {
  const theme = useTheme();
  return (
    <Box marginTop={marginTop} flexWrap="wrap" columnGap={1}>
      {pairs.map(([key, verb]) => (
        <Text key={key} color={theme.muted}>
          <Text color={theme.accent}>{key}</Text> {verb}
        </Text>
      ))}
    </Box>
  );
}
