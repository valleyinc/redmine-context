/**
 * Tela de onboarding: sucesso (#28) — splash comemorativa mostrando o usuário
 * autenticado (`OnboardingContext.user`, preenchido por `validating.tsx`/
 * `api-key.tsx` ao concluir com sucesso).
 *
 * Único lugar da TUI onde um capricho visual mais forte é permitido pelo
 * guideline do tema (`../../theme.tsx`): borda DUPLA + `theme.accent` em
 * destaque, para marcar visualmente a conclusão do fluxo — em qualquer outra
 * tela isso seria decoração em excesso (o guideline pede moderação com
 * `accent`), mas aqui é o clímax de um fluxo que só acontece uma vez por
 * instância configurada.
 *
 * `Enter` segue para a home (M2-06, #29) com a PILHA ZERADA (`resetTo`) —
 * sem telas do onboarding sobrando por baixo para um Esc alcançar. A home é
 * o destino pós-onboarding: lista "minhas issues" com a credencial recém
 * salva.
 */
import { Box, Text, useInput } from 'ink';
import { useCallback, useRef } from 'react';

import { terminalLine } from '../../../../index.js';
import { ShortcutFooter, type ShortcutPair } from '../../components/shortcut-footer.js';
import { useNavigation } from '../../navigation.js';
import { symbols } from '../../symbols.js';
import { useTheme } from '../../theme.js';
import { useOnboarding } from './onboarding-context.js';

/** Último passo do onboarding: Enter leva à home (#399). */
const CONTINUE_SHORTCUT: ReadonlyArray<ShortcutPair> = [['Enter', 'continua.']];

/** Tela de onboarding: sucesso — `Enter` segue para a home (pilha zerada via `resetTo`). */
export function OnboardingSuccessScreen() {
  const theme = useTheme();
  const { resetTo } = useNavigation();
  const { user } = useOnboarding();

  // Handler ESTÁVEL (useCallback + refs, padrão do repo — ver text-input.tsx/app.tsx):
  // identidade nova a cada render des/re-subscreve o useInput e pode perder um Enter rápido.
  const resetToRef = useRef(resetTo);
  resetToRef.current = resetTo;
  const handleInput = useCallback((_input: string, key: { return: boolean }) => {
    if (key.return) {
      resetToRef.current('home');
    }
  }, []);
  useInput(handleInput);

  return (
    <Box
      flexDirection="column"
      alignItems="center"
      paddingX={3}
      paddingY={1}
      borderStyle="double"
      borderColor={theme.accent}
    >
      <Text color={theme.accent}>
        {symbols.star} Login concluído com sucesso! {symbols.star}
      </Text>
      <Box marginTop={1}>
        <Text color={theme.primary}>
          {symbols.tick} Bem-vindo{user !== undefined ? `, ${terminalLine(user.name)}` : ''}!
        </Text>
      </Box>
      {user !== undefined ? (
        <Box>
          <Text color={theme.muted}>Usuário: {terminalLine(user.login)}</Text>
        </Box>
      ) : null}
      <ShortcutFooter pairs={CONTINUE_SHORTCUT} />
    </Box>
  );
}
