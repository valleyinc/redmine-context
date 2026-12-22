import { describe, expect, it } from 'vitest';

import { cutAtWord, leadingPhrase, wrapLine, wrapText } from '../../../src/surfaces/tui/wrap.js';

describe('wrapLine', () => {
  // Caso esperado: quebra entre palavras, respeitando a largura.
  it('quebra sem cortar palavras', () => {
    expect(wrapLine('uma frase bem comprida', 10)).toEqual(['uma frase', 'bem', 'comprida']);
  });

  it('devolve a linha intacta quando cabe', () => {
    expect(wrapLine('curta', 10)).toEqual(['curta']);
    // Exatamente na largura não quebra.
    expect(wrapLine('1234567890', 10)).toEqual(['1234567890']);
  });

  // Edge case: palavra maior que a largura (URL, hash, caminho) precisa quebrar
  // à força — deixá-la passar estouraria o viewport, que é o bug de origem.
  it('quebra à força palavra maior que a largura', () => {
    expect(wrapLine('abcdefghijkl', 5)).toEqual(['abcde', 'fghij', 'kl']);
  });

  it('mistura palavra longa com palavras normais', () => {
    expect(wrapLine('ok abcdefghijkl fim', 5)).toEqual(['ok', 'abcde', 'fghij', 'kl', 'fim']);
  });

  // Failure case: largura inválida não pode gerar laço infinito nem array vazio.
  it.each([0, -5])('devolve o texto inteiro para largura %i', (width) => {
    expect(wrapLine('qualquer coisa', width)).toEqual(['qualquer coisa']);
  });

  it('preserva a linha vazia', () => {
    expect(wrapLine('', 10)).toEqual(['']);
  });

  // Conta code points, como `./truncate.ts` — acento não pode contar dobrado.
  it('mede acentuação como um caractere', () => {
    expect(wrapLine('ação', 4)).toEqual(['ação']);
  });

  // Revisão de segurança do #393: uma "palavra" de 1 MiB numa nota (base64, log) travava a TUI
  // de quem abria a issue (~30 s por render), porque cada pedaço recopiava o resto.
  it('palavra de 1 MiB quebra em tempo linear', () => {
    const start = performance.now();
    const lines = wrapLine('x'.repeat(1 << 20), 80);
    expect(performance.now() - start).toBeLessThan(10_000); // folgado: o runner de macOS é lento; quadrático leva ~30 s
    expect(lines).toHaveLength(Math.ceil((1 << 20) / 80));
    expect(lines[0]).toBe('x'.repeat(80));
    expect(lines.at(-1)).toBe('x'.repeat((1 << 20) % 80));
  }, 15_000);

  it('palavra longa com acento e emoji corta por code point', () => {
    expect(wrapLine('ááááá😀😀', 3)).toEqual(['ááá', 'áá😀', '😀']);
  });
});

describe('wrapText', () => {
  it('quebra cada linha e preserva as linhas em branco', () => {
    expect(wrapText('uma frase longa\n\nfim', 9)).toEqual(['uma frase', 'longa', '', 'fim']);
  });

  // O caso real que motivou o wrap: parágrafo único de descrição de chamado.
  it('divide um parágrafo longo em linhas do tamanho pedido', () => {
    const paragrafo =
      'exibida com a separação de milhares por ponto e das casas decimais por vírgula conforme o padrão';
    const lines = wrapText(paragrafo, 40);

    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect([...line].length).toBeLessThanOrEqual(40);
    // Nenhum caractere se perde na quebra.
    expect(lines.join(' ')).toBe(paragrafo);
  });
});

describe('cutAtWord (#402)', () => {
  it('cabe: volta o texto igual', () => {
    expect(cutAtWord('Detalhe da issue', 16, '…')).toBe('Detalhe da issue');
  });

  it('corta no limite de palavra, sem espaço antes da reticência', () => {
    expect(cutAtWord('Minhas issues abertas', 16, '…')).toBe('Minhas issues…');
    expect(cutAtWord('Aguardando validação do cliente', 16, '…')).toBe('Aguardando…');
  });

  it('leadingPhrase: as palavras até a 1ª que não é preposição ou artigo, o menor corte que ainda diz algo', () => {
    expect(leadingPhrase('Aguardando validação do cliente')).toBe('Aguardando');
    expect(leadingPhrase('Em andamento')).toBe('Em andamento');
    expect(leadingPhrase('De acordo com o gestor')).toBe('De acordo');
    expect(leadingPhrase('de')).toBe('de'); // só preposição: volta inteiro
    expect(leadingPhrase('Em  andamento')).toBe('Em  andamento'); // espaço duplo não conta como palavra
  });

  it('não deixa preposição ou artigo pendurado antes da reticência (N1 do designer)', () => {
    expect(cutAtWord('Detalhe da issue', 15, '…')).toBe('Detalhe…');
    expect(cutAtWord('Aguardando validação do cliente', 28, '…')).toBe('Aguardando validação…');
    expect(cutAtWord('De acordo com o gestor', 6, '…')).toBe('De…'); // sobrou só a preposição: fica
  });

  it('palavra maior que o espaço é cortada à força', () => {
    expect(cutAtWord('Reautenticação', 6, '…')).toBe('Reaut…');
  });

  it('sem espaço nem para a reticência: só a reticência, inclusive em ASCII', () => {
    expect(cutAtWord('Detalhe', 1, '…')).toBe('…');
    expect(cutAtWord('Detalhe', 3, '...')).toBe('...');
    expect(cutAtWord('Detalhe', 0, '…')).toBe('…');
  });
});
