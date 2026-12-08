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
