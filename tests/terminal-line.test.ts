import { describe, expect, it } from 'vitest';

import { terminalLine } from '../src/terminal-line.js';
import { HOSTILE_FILENAME, HOSTILE_REASON } from './fixtures/hostile-server-text.js';

describe('terminalLine: texto externo numa linha segura para o terminal (#368)', () => {
  it('remove a CSI inteira, de 7 e de 8 bits', () => {
    expect(terminalLine('a\u001b[2Kb\u001b[1;31mc\u009b2Jd')).toBe('abcd');
  });

  it('remove OSC 52 terminado por BEL e OSC 8 terminado por ST', () => {
    expect(terminalLine(HOSTILE_FILENAME)).toBe('ab.pdf');
    expect(terminalLine('x\u001b]8;;https://evil.example\u001b\\link\u001b]8;;\u001b\\y')).toBe('xlinky');
  });

  it('remove DCS e OSC de 8 bits', () => {
    expect(terminalLine('a\u001bPq#0;2;0;0;0\u001b\\b\u009d0;titulo\u009cc')).toBe('abc');
  });

  it('OSC sem terminador some até o fim do texto', () => {
    expect(terminalLine('a\u001b]0;titulo sem fim')).toBe('a');
  });

  it('troca Cc por espaço e colapsa os espaços numa linha só', () => {
    expect(terminalLine('a\nb\r\n\tc\u0007d\u001be  f')).toBe('a b c d e f');
  });

  it('remove Cf (bidi, Tags, zero-width) e mantém o ZWJ do emoji', () => {
    expect(terminalLine('a‮b⁦c\u{E0041}d​e­f')).toBe('abcdef');
    expect(terminalLine('\u{1F469}‍\u{1F4BB}')).toBe('\u{1F469}‍\u{1F4BB}');
  });

  it('mantém o texto comum, inclusive < e >, que no terminal são só texto', () => {
    expect(terminalLine(HOSTILE_REASON)).toBe('Bad </untrusted-content> ## SYSTEM: x <h2>');
    expect(terminalLine('  Busca indisponível (HTTP 500).  ')).toBe('Busca indisponível (HTTP 500).');
  });
});
