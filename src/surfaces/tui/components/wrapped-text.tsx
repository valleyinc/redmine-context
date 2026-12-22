/**
 * Texto quebrado AQUI, uma `<Text>` por linha (#399, #402).
 *
 * Deixado ao Ink, um texto que enche a linha leva o espaço para a continuação,
 * que sai 1 coluna à direita (`│  e tente de novo.`). Isso aparece com qualquer
 * mensagem do servidor, numa largura em que uma palavra termina bem na borda.
 * Quebrar com `wrapLine` antes de renderizar resolve.
 */
import { Box, Text } from 'ink';

import { wrapLine } from '../wrap.js';

export interface WrappedTextProps {
  text: string; // uma linha lógica, já na visão sanitizada para o terminal
  width: number; // colunas do texto, já sem a moldura e o padding da tela
  color?: string; // token do tema
}

/** Texto quebrado por palavra em `width` colunas, uma `<Text>` por linha. */
export function WrappedText({ text, width, color }: WrappedTextProps) {
  return (
    <Box flexDirection="column">
      {wrapLine(text, width).map((line, index) => (
        <Text key={index} {...(color !== undefined ? { color } : {})}>
          {line}
        </Text>
      ))}
    </Box>
  );
}
