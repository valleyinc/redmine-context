/**
 * Quebra de linha por LARGURA para as viewports roláveis da TUI.
 *
 * `../components/scroll-view.tsx` mostra `height` ITENS do array `lines` e
 * assume que cada item ocupa UMA linha na tela. Texto vindo do Redmine não
 * respeita isso: a descrição de um chamado costuma ter parágrafos de centenas
 * de caracteres, o Ink os quebra sozinho em várias linhas visuais, e a conta do
 * viewport passa a errar — o conteúdo escapa da janela, o começo das frases
 * some e a moldura da aplicação aparece em pedaços no meio do texto.
 *
 * Quebrando ANTES de montar as linhas, cada item volta a ser uma linha visual e
 * o ScrollView fica correto sem precisar saber medir texto.
 *
 * A medida é em code points (`[...text]`), a mesma convenção de `./truncate.ts`:
 * suficiente para o conteúdo latino dos chamados e sem trazer dependência de
 * largura de glifo (CJK/emoji contariam 2 colunas).
 */

/**
 * Quebra um parágrafo em linhas de no máximo `width` colunas, sem cortar
 * palavras (exceto quando a palavra sozinha excede a largura).
 *
 * @param text - Uma linha lógica (sem `\n`).
 * @param width - Largura disponível em colunas; `<= 0` devolve o texto inteiro
 *   numa linha só (não há o que quebrar de forma útil).
 * @returns As linhas resultantes; nunca vazio — texto vazio devolve `['']` para
 *   preservar a linha em branco do original.
 * @example
 * wrapLine('uma frase bem comprida', 10); // ['uma frase', 'bem', 'comprida']
 */
export function wrapLine(text: string, width: number): string[] {
  if (width <= 0) return [text];
  const chars = [...text];
  if (chars.length <= width) return [text];

  const lines: string[] = [];
  let current = '';

  const pushCurrent = (): void => {
    if (current.length > 0) {
      lines.push(current);
      current = '';
    }
  };

  for (const word of text.split(' ')) {
    const wordLength = [...word].length;
    const currentLength = [...current].length;

    // Palavra maior que a largura (URL, hash, caminho): quebra à força, em
    // pedaços do tamanho da linha — melhor que estourar o viewport. Corta por
    // índice: recopiar o resto a cada pedaço era quadrático (1 MiB levava ~30 s).
    if (wordLength > width) {
      pushCurrent();
      const wordChars = [...word];
      let start = 0;
      for (; start + width < wordChars.length; start += width) {
        lines.push(wordChars.slice(start, start + width).join(''));
      }
      current = wordChars.slice(start).join('');
      continue;
    }

    if (currentLength === 0) {
      current = word;
    } else if (currentLength + 1 + wordLength <= width) {
      current = `${current} ${word}`;
    } else {
      pushCurrent();
      current = word;
    }
  }

  pushCurrent();
  return lines.length > 0 ? lines : [''];
}

/**
 * Quebra um texto multi-linha, preservando as linhas em branco do original.
 *
 * @param text - Texto com `\n` (descrição de issue, nota de journal).
 * @param width - Largura disponível em colunas.
 * @returns Todas as linhas já ajustadas à largura.
 */
export function wrapText(text: string, width: number): string[] {
  return text.split('\n').flatMap((line) => wrapLine(line, width));
}

/** Palavras que não fecham um corte: `Detalhe…`, não `Detalhe da…` (#402, N1 do designer). */
const DANGLING_WORDS = new Set(['a', 'o', 'as', 'os', 'e', 'de', 'da', 'do', 'das', 'dos', 'em', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'à', 'às', 'para', 'por', 'com', 'um', 'uma']);

/**
 * As palavras até a 1ª que não é preposição ou artigo: o menor corte que ainda diz algo
 * (`Em andamento`, não `Em…`). Só preposição ou artigo: volta o texto inteiro.
 */
export function leadingPhrase(text: string): string {
  const words = text.split(' ');
  const index = words.findIndex((word) => word !== '' && !DANGLING_WORDS.has(word.toLowerCase())); // espaço duplo deixa palavra vazia
  return index === -1 ? text : words.slice(0, index + 1).join(' ');
}

/**
 * Corta `text` em até `max` colunas no limite de palavra, terminando com a
 * reticência: `Detalhe…`, não `Detalhe da i…` (#402). Preposição ou artigo no
 * fim do corte sai junto, se sobrar outra palavra. Se cabe, volta igual; sem
 * espaço nem para a reticência, volta só ela. Palavra maior que o espaço é
 * cortada à força, como no {@link wrapLine}.
 *
 * @param text - Texto de uma linha.
 * @param max - Colunas disponíveis.
 * @param ellipsis - Marcador de corte (`…`, ou `...` em ASCII).
 * @returns O texto inteiro, cortado com a reticência ou só a reticência.
 * @example
 * cutAtWord('Aguardando validação do cliente', 16, '…'); // 'Aguardando…'
 */
export function cutAtWord(text: string, max: number, ellipsis: string): string {
  if (text.length <= max) return text;
  if (max <= ellipsis.length) return ellipsis;
  const words = wrapLine(text, max - ellipsis.length)[0]!.trimEnd().split(' ');
  while (words.length > 1 && DANGLING_WORDS.has(words[words.length - 1]!.toLowerCase())) words.pop();
  return `${words.join(' ')}${ellipsis}`;
}
