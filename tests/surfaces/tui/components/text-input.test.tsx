/**
 * Testes do `TextInput` (M2-05.1) — input de texto Ink puro reutilizável
 * pelas telas de onboarding: eco normal, eco mascarado (senha) e o toggle
 * `isActive` que evita capturar teclado quando outro campo da mesma tela
 * está com foco. Escrito ANTES da implementação (TDD).
 */
import { Text } from 'ink';
import { cleanup, render } from 'ink-testing-library';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TextInput, type TextInputProps } from '../../../../src/surfaces/tui/components/text-input.js';
import { resetTypingGuard } from '../../../../src/surfaces/tui/hooks/use-typing-guard.js';
import { ThemeProvider } from '../../../../src/surfaces/tui/theme.js';
import { press, typeText } from '../helpers/keys.js';

// `typeText` espera `isTyping()`: um campo de um teste anterior, ainda montado,
// deixaria a guarda ligada e a espera passaria sem o campo deste teste.
afterEach(() => {
  cleanup();
  resetTypingGuard();
});

/** Caractere DEL (0x7f) — tecla Backspace física na maioria dos terminais (ver `parse-keypress` do Ink). */
const BACKSPACE_KEY = String.fromCharCode(0x7f);
/** Enter (retorno de carro). */
const ENTER = '\r';

/** Harness controlado: mantém o valor em estado local, como as telas reais fazem. */
function Harness({
  showMarker = true,
  ...inputProps
}: Pick<TextInputProps, 'mask' | 'isActive' | 'onSubmit' | 'reservedChars'> & {
  /** Renderiza `marker:<value>` para inspeção do estado bruto — desligado no teste de máscara, que existe justamente para provar que o valor bruto NUNCA aparece no frame. */
  showMarker?: boolean;
}) {
  const [value, setValue] = useState('');
  return (
    <ThemeProvider>
      <TextInput
        value={value}
        onChange={setValue}
        placeholder="digite aqui"
        {...inputProps}
      />
      {showMarker ? <Text>marker:{value}</Text> : null}
    </ThemeProvider>
  );
}

describe('TUI: TextInput', () => {
  it('mostra o placeholder quando vazio', () => {
    const { lastFrame } = render(<Harness />);
    expect(lastFrame()).toContain('digite aqui');
  });

  it('eco normal: caracteres digitados aparecem no frame', async () => {
    const { lastFrame, stdin } = render(<Harness />);
    await typeText(stdin, 'abc');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('marker:abc');
    });
  });

  it('backspace (DEL físico) remove o último caractere', async () => {
    const { lastFrame, stdin } = render(<Harness />);
    await typeText(stdin, 'abc');
    await vi.waitFor(() => expect(lastFrame()).toContain('marker:abc'));
    await press(stdin, BACKSPACE_KEY);
    // Reason: "marker:ab" sozinho seria um falso positivo (é substring de
    // "marker:abc") — o `$` de fim de linha garante que o "c" foi mesmo removido.
    await vi.waitFor(() => expect(lastFrame()).toMatch(/marker:ab$/m));
  });

  it('Enter chama onSubmit com o valor atual', async () => {
    const onSubmit = vi.fn();
    const { stdin, lastFrame } = render(<Harness onSubmit={onSubmit} />);
    await typeText(stdin, 'abc');
    await vi.waitFor(() => expect(lastFrame()).toContain('marker:abc'));
    await press(stdin, ENTER);
    await vi.waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith('abc');
    });
  });

  it('mask: NUNCA ecoa o valor real — só o caractere de máscara repetido', async () => {
    // showMarker=false: o objetivo deste teste é justamente provar que o
    // valor bruto não aparece em NENHUM lugar do frame — um marker de
    // depuração que reexibisse `value` cru contradiria o próprio teste.
    const { lastFrame, stdin } = render(<Harness mask="•" showMarker={false} />);
    await typeText(stdin, 'senha123');
    await vi.waitFor(() => {
      expect(lastFrame()).toContain('•'.repeat('senha123'.length));
    });
    expect(lastFrame()).not.toContain('senha123');
  });

  it('isActive=false: ignora teclado (não captura digitação)', async () => {
    const { lastFrame, stdin } = render(<Harness isActive={false} />);
    // Sem campo ativo não há `isTyping()` a esperar; `press` assenta a árvore,
    // então a ausência abaixo é lida depois de a tecla ter tido chance de agir.
    await press(stdin, 'abc');
    expect(lastFrame()).toContain('marker:');
    expect(lastFrame()).not.toContain('marker:abc');
  });

  describe('reservedChars (M2-07, #30)', () => {
    it('ignora um caractere reservado isolado (não vira texto digitado)', async () => {
      const { lastFrame, stdin } = render(<Harness reservedChars={['f']} />);
      // Reason: precisamos provar uma AUSÊNCIA — `typeText` só devolve com a
      // árvore assentada, então o (não-)efeito já teria acontecido.
      await typeText(stdin, 'f');
      expect(lastFrame()).toContain('marker:');
      expect(lastFrame()).not.toContain('marker:f');
    });

    it('caracteres não reservados continuam sendo digitados normalmente', async () => {
      const { lastFrame, stdin } = render(<Harness reservedChars={['f']} />);
      await typeText(stdin, 'bug');
      await vi.waitFor(() => {
        expect(lastFrame()).toContain('marker:bug');
      });
    });

    it('uma sequência colada que CONTÉM o caractere reservado ainda é digitada por inteiro', async () => {
      const { lastFrame, stdin } = render(<Harness reservedChars={['f']} />);
      await typeText(stdin, 'focus');
      await vi.waitFor(() => {
        expect(lastFrame()).toContain('marker:focus');
      });
    });

    it('sem reservedChars (default): nenhum caractere é bloqueado', async () => {
      const { lastFrame, stdin } = render(<Harness />);
      await typeText(stdin, 'f');
      await vi.waitFor(() => {
        expect(lastFrame()).toContain('marker:f');
      });
    });
  });
});

describe('TextInput: teclas em sequência rápida (achado A2 do QA)', () => {
  /** Campo controlado mínimo, como as telas de onboarding usam. */
  function Harness({ initial = '' }: { initial?: string }) {
    const [value, setValue] = useState(initial);
    return (
      <ThemeProvider>
        <TextInput value={value} onChange={setValue} />
      </ThemeProvider>
    );
  }

  // Duas teclas podem chegar ANTES do commit do React. Com a ref do valor
  // sincronizada só no render, ambas partiam do mesmo valor velho e a última
  // vencia — digitar uma URL em velocidade normal corrompia o campo.
  it('não perde teclas digitadas antes do re-render', async () => {
    const { stdin, lastFrame } = render(<Harness />);

    // Escrita crua de propósito (sem `press`, que assenta o React a cada
    // tecla): sem await ENTRE as escritas é que se reproduz a digitação
    // rápida — as três chegam antes do commit do React.
    stdin.write('a');
    stdin.write('b');
    stdin.write('c');

    await vi.waitFor(() => expect(lastFrame()).toContain('abc'));
  });

  it('backspace em sequência também não se perde', async () => {
    const BACKSPACE = '\u0008';
    const { stdin, lastFrame } = render(<Harness initial="abcd" />);

    // Escrita crua de propósito (sem `press`): as duas teclas têm de chegar
    // antes do commit do React, como no teste acima.
    stdin.write(BACKSPACE);
    stdin.write(BACKSPACE);

    // O frame INTEIRO: "abc" (um backspace perdido) também contém "ab" e não
    // contém "abcd" — era o que passava com a ref sincronizada só no render.
    await vi.waitFor(() => expect(lastFrame()).toBe('ab'));
  });
});
