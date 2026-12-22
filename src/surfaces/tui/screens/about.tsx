/**
 * Tela de atalhos da TUI — placeholder do scaffold M2-01.
 *
 * Existe também para provar o roteador: `?` na tela de boas-vindas navega até
 * aqui, `b` volta — a troca de componente é o que o teste de render valida.
 * `b` chama `pop()` (M2-04): mesmo efeito do atalho global `Esc`
 * (`../app.tsx`), mantido aqui como atalho adicional específico desta tela.
 * Cores vêm do tema central (M2-02, `useTheme()`) — nenhum literal de cor
 * aqui, ver `theme.ts` para o guideline de uso de cada token.
 */
import { Box, Text, useInput } from 'ink';

import { ShortcutFooter, type ShortcutPair } from '../components/shortcut-footer.js';
import { useTerminalWidth } from '../hooks/use-terminal-width.js';
import { useNavigation } from '../navigation.js';
import { useTheme } from '../theme.js';
import { wrapLine } from '../wrap.js';
import { hasModifier } from '../shortcut-key.js';

/** Única ação da tela além do Esc global (#399). */
const BACK_SHORTCUT: ReadonlyArray<ShortcutPair> = [['b', 'volta.']];

/** Lista de atalhos conhecidos pela TUI (crescerá conforme novas telas chegam). */
const SHORTCUTS: Array<{ key: string; description: string }> = [
  { key: '?', description: 'mostra esta tela de atalhos' },
  { key: 'd', description: 'abre o diagnóstico (doctor)' },
  { key: 'c', description: 'abre a configuração (instância e logout)' },
  { key: 'a', description: 'abre a aparência (paleta de cores)' },
  { key: 'Ctrl+O', description: 'exporta o bundle da issue (no detalhe)' },
  { key: 'Ctrl+T', description: 'abre o painel de jobs (na home e no detalhe)' },
  { key: 'b / Esc', description: 'volta para a tela anterior' },
  { key: 'q', description: 'sai da TUI' },
];
/** Coluna das teclas: "b / Esc", a mais larga (7), mais 2 de respiro; "Ctrl+O" e "Ctrl+T" têm 6 (#399). */
const KEY_COL = 9;
/** Colunas fora da descrição: moldura da aplicação 2, `paddingX` da tela 2 e a coluna das teclas. */
const DESCRIPTION_WIDTH_OVERHEAD = 4 + KEY_COL;

/** Tela de atalhos: `b` (ou `Esc`, atalho global) volta para a tela anterior (ver `app.tsx`). */
export function AboutScreen() {
  const { pop } = useNavigation();
  const theme = useTheme();
  const descriptionWidth = useTerminalWidth() - DESCRIPTION_WIDTH_OVERHEAD;

  useInput((input, key) => {
    if (hasModifier(key)) return;
    if (input === 'b') {
      pop();
    }
  });

  return (
    <Box flexDirection="column" paddingX={1} paddingY={1}>
      <Text color={theme.primary}>
        Atalhos
      </Text>
      <Box marginTop={1} flexDirection="column">
        {/* Tecla numa caixa de largura fixa: a descrição começa sempre na mesma
            coluna. A quebra é feita aqui, uma <Text> por linha: deixada ao Ink,
            a linha que enchia a largura levava o espaço para a continuação, que
            saía 1 coluna à direita (#399). */}
        {SHORTCUTS.map((shortcut) => (
          <Box key={shortcut.key}>
            <Box width={KEY_COL} flexShrink={0}>
              <Text color={theme.accent}>{shortcut.key}</Text>
            </Box>
            <Box flexDirection="column">
              {wrapLine(shortcut.description, descriptionWidth).map((line, index) => (
                <Text key={index}>{line}</Text>
              ))}
            </Box>
          </Box>
        ))}
      </Box>
      <ShortcutFooter pairs={BACK_SHORTCUT} />
    </Box>
  );
}
