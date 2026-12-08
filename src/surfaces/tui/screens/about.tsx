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
import { useNavigation } from '../navigation.js';
import { useTheme } from '../theme.js';

/** Única ação da tela além do Esc global (#399). */
const BACK_SHORTCUT: ReadonlyArray<ShortcutPair> = [['b', 'volta.']];

/** Lista de atalhos conhecidos pela TUI (crescerá conforme novas telas chegam). */
const SHORTCUTS: Array<{ key: string; description: string }> = [
  { key: '?', description: 'abre esta tela' },
  { key: 'd', description: 'abre o doctor (diagnóstico: Node, instância, credencial, conectividade)' },
  { key: 'c', description: 'abre a configuração (instância + logout)' },
  { key: 'a', description: 'abre a aparência (escolher a paleta de cores)' },
  { key: 'Shift+E', description: 'exporta o bundle da issue aberta (no detalhe)' },
  { key: 'Shift+T', description: 'abre o painel de jobs da sessão (na home/detalhe)' },
  { key: 'b / Esc', description: 'volta para a tela anterior' },
  { key: 'q', description: 'sai da TUI' },
];

/** Tela de atalhos: `b` (ou `Esc`, atalho global) volta para a tela anterior (ver `app.tsx`). */
export function AboutScreen() {
  const { pop } = useNavigation();
  const theme = useTheme();

  useInput((input) => {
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
        {SHORTCUTS.map((shortcut) => (
          <Text key={shortcut.key}>
            <Text color={theme.accent}>
              {shortcut.key}
            </Text>{' '}
            {shortcut.description}
          </Text>
        ))}
      </Box>
      <ShortcutFooter pairs={BACK_SHORTCUT} />
    </Box>
  );
}
