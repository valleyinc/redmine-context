# ADR-006 — Bundle legível: nomes no lugar de códigos, fences por seção e idioma

**Status**: Proposto (2026-11-26)
**Relaciona**: complementa o ADR-005 (item 4, marcação untrusted) · substitui o item 3 do ADR-004 (chave da camada issue)

## Contexto

O bundle chega ao leitor (humano ou LLM) com códigos que ninguém decifra: `Atribuída (#7)`,
`#42` de um usuário que não aparece na issue, `campo #17`, `Journal #1001`, `Anexo #2002`.
O histórico do Redmine grava ids, e a issue só traz o nome do estado atual.

A marcação anti prompt-injection do ADR-005 é aplicada a cada valor. Um bundle real teve 26
fences `<untrusted-content>`, uma no nome e outra no valor de cada custom field e em cada lado de
cada alteração. A proteção funciona, mas a leitura fica ruim.

Restrições: a ferramenta lê instâncias 4.x, 5.x e 6.x, com usuários que não são admin
(`/users.json` e `/custom_fields.json` exigem admin), e roda em processos longos (TUI e MCP).

## Decisão

1. **Uma fence por seção**: assunto, descrição, custom fields, cada journal, relações,
   sub-issues, anexos e busca. Uma nota no topo do bundle explica a tag e os glifos
   de controle (`␛`, `␇`, `\u{…}`, #394). O nome
   `<untrusted-content>` continua o mesmo, é neutro em idioma e compatível com quem já lê o bundle.
2. **Estrutura que não pode ser forjada**: dentro do bloco, cada valor externo fica numa linha
   só; notas de journal vêm citadas linha a linha (`> `); o cabeçalho do journal (data e autor)
   fica fora do bloco, com o autor numa linha e a tag neutralizada (`oneLine`); a sanitização
   completa dos nomes (item 3) vem na M8 (#282/#283). A neutralização de fuga normaliza com
   NFKC e cobre atributos, sinais de menor e maior de largura cheia, entidades HTML e
   caracteres de largura zero.
   *Exceção (M7-03.1):* um valor que é o único do seu bloco mantém as quebras: a descrição
   (achatá-la destruiria listas e código). Ali só a fronteira da fence importa, pois uma linha
   forjada só forja conteúdo que já é não confiável. O texto extraído de anexo também mantém as
   quebras, mas divide o bloco dos anexos (M7-03.4): sai citado com `    > ` por `quoteLines`,
   para não forjar a linha de outro anexo. Valores em blocos com vários deles (custom fields,
   alterações de journal, relações, sub-issues, anexos, busca) passam por `flatten`, que
   reconhece todo fim de linha (`\r` solto, VT, FF, NEL, LS, PS, FS, GS, RS). O helper
   `fenceSection` não achata; isso fica com quem chama.
   *Custom fields (M7-03.2):* uma linha `nome: valor` por campo, sem escape. O primeiro `: `
   só delimita o nome quando o nome não tem `: ` — ambiguidade aceita, pois quem controla o
   nome já controla a linha e o JSON segue estruturado. Forjar uma linha só *visualmente* com
   CSI de cursor (`ESC[2K`, `ESC[1E`), BS ou outro controle C0 para quem dá `cat` no arquivo
   deixou de ser possível no #372: o controle sai como glifo (abaixo).
   *Journals (M7-03.3):* o cabeçalho (`### Journal #id — data — autor`) fica fora; alterações e
   nota vão num bloco só por journal. Uma alteração por linha, `campo: antes → depois`, com
   rótulo e cada lado achatados por `flatten` (o nome resolvido também vem da instância). A
   marca `trusted` não separa mais nada no bundle: a linha inteira entra no bloco, porque a fence
   marca dado externo e um rótulo nosso dentro dela não faz mal. O campo continua em
   `DetailPart` por ser API pública. A nota vem depois, citada por `quoteLines` (linha vazia vira
   `>`, as vazias do fim somem), quebrada em todo fim de linha que o `flatten` reconhece, não só
   em `\n`: um `\r` solto viraria uma linha sem `> ` no CommonMark e no `splitlines()`. O
   prefixo `> ` é nosso e entra DEPOIS da neutralização: `fenceSection` recebe `BlockLine`
   (texto puro ou `[prefixo, texto]`), neutraliza os textos unidos uma vez (I4) e recoloca os
   prefixos: no meio do texto, o `>` da citação cortaria a tag partida entre duas linhas, que
   o leitor da citação vê unida. Journal sem nota e sem alteração fica com o placeholder fora, sem bloco vazio.
   Fora de bloco, nomes de ref e datas inválidas (cabeçalho do journal e Metadados) passam por
   `oneLine` (`flatten` + neutralização): uma linha, sem tag, sem forjar journal nem fence. Riscos
   aceitos: um rótulo da instância que comece com `>` imita uma linha da nota, e o rótulo sai cru
   de `detail.name` quando o atributo ou o tipo de relação é desconhecido (vem da instância ou de
   plugin). Quem controla o nome já controla a linha, e o JSON segue estruturado.
   *Relações, sub-issues, anexos e busca (M7-03.4):* um bloco por seção, uma linha por item, as
   linhas de antes sem a fence inline; todo valor externo passa por `flatten`. O tipo de relação
   entra no bloco: o normalize não o valida e plugins criam tipos. A issue pai fica fora, porque é
   só um número montado por nós; quando ganhar assunto (decisão 7), entra no bloco das
   sub-issues. Nos anexos, nome e descrição achatados, a URL (filename percent-encoded, surrogate
   órfão como U+FFFD) e os artefatos ficam no bloco; o texto extraído vem citado por
   `quoteLines(texto, '    ')`, que devolve UMA entrada `[prefixo, texto]`: o prefixo vale para
   cada linha física, e o `fenceSection` o aplica em janelas, sem estrutura por linha (32 MiB
   de texto extraído em cerca de 1 s). A citação tem teto de 1 Mi caracteres para a seção de
   anexos inteira (`EXTRACTED_TEXT_MAX`, #369), medido como ela sai: com o prefixo de cada linha
   e os glifos do `visibleControls`. O teto é da seção porque a dobra da fence roda uma vez sobre
   o bloco inteiro: com teto só por anexo, 32 anexos de 1 Mi chegavam a 4 GB de pico. O
   `fitExtractedTexts` reparte o teto em duas passadas: cada anexo com texto tem 1/N; o que os
   pequenos não usam vai aos cortados. O `fitQuoted` corta na última quebra que cabe, se ela
   guardar ao menos metade da parte do anexo, senão no meio da linha (sem partir par substituto,
   `\u{…}` nem ZWJ/FE0F que compõe), e lê no máximo a parte mais 1 caractere, então o texto
   enorme não chega à dobra da fence. Sem o teto, 32 MiB de U+33AF hostil chegavam a 1,9 GB de
   pico; com ele, 32 anexos hostis (um de 32 MiB) ficam abaixo de 512 MiB. Uma nota do catálogo,
   fora da citação, aponta o JSON, que leva o texto inteiro: "Texto truncado em N de M
   caracteres pelo teto do bundle Markdown", ou "Texto omitido" quando nada visível coube; espaço
   e quebra no fim não contam como corte nem gastam o teto (o `size` para na última linha visível,
   como o `quoteLines`). Id de anexo repetido, que só um servidor hostil manda, cita o texto uma
   vez: a repetição sai como omitida. A `get_attachment_text` usa o mesmo teto para o texto de um
   anexo (#421): o `fitBlock` é a medida do `fitQuoted` sem prefixo e corta antes da fence. Sem
   prefixo, a quebra custa 1 (o CRLF, 1 para 2 unidades, então lê até o dobro do teto mais 1), e
   as linhas em branco contam no tamanho, porque o `fenceBlock` as mantém; a regra da metade conta
   só o que aparece, como na citação. Vazio é o do `quoteLines` (`isBlank`: NEL e FS/GS/RS são
   espaço), não o `trim` do JS. A nota da tool diz o mesmo que a do Markdown e como pedir o
   completo: `get_issue_context` com `format: 'json'` e `extract_attachments: true` (sem a flag, o
   JSON não leva o texto). A nota do Markdown não cita a `get_issue_context` nem o
   `format: 'json'`: o mesmo bundle sai pela CLI, pela TUI e pelo MCP; quem o lê pelo MCP já pediu
   `extract_attachments`; e o renderizador saber a superfície acoplaria o bundle ao MCP. Com 32 MiB
   hostis (a carga do teste de memória: um gatilho de cada leitura e o resto de U+33AF), o pico da
   tool caiu de 3,7 a 5 GB para cerca de 280 MiB. A busca ganha a nota de topo; consulta e resultados vão num bloco
   só. A degradação sai como aviso de texto fixo do catálogo (`search.warning`), fora do bloco:
   a mensagem do erro traz reason phrase, corpo e URL do servidor e fica só em `warnings`.
   *Teste de propriedade (M7-04, #211):* `tests/bundle/fence-property.test.ts` põe payload hostil
   em todos os campos do Redmine ao mesmo tempo (forjas de linha, a matriz do M7-02.1, os
   `FENCE_SPLIT_PAIRS` e combinações com seeds fixas), no bundle, na busca e no
   `get_attachment_text`, e exige que o ESQUELETO (linhas fora dos blocos, cortadas em todo fim
   de linha do `flatten`, casadas por uma allowlist ancorada montada do catálogo, com nomes,
   datas, ids de journal e contagens mascarados) seja igual ao do mesmo render com texto comum,
   e que as únicas tags sejam as dos blocos reais. Comparar o esqueleto, e não só o vocabulário,
   pega a forja feita só de linhas aceitas (outro `- **Status:**`). O oráculo da fixture usa o
   mesmo fim de nome da `FENCE_TAG` (`\b`, escrito `(?!\w)`): `</untrusted-contentok>` não é tag
   para nenhum dos dois e passa intacto. Risco aceito (A6): sósias de `<` que a NFKD não dobra e
   que não estão no mapa (`˂ ᐸ ⟨ 〈 ‹`) passam intactos; o teste os caracteriza. Nenhum leitor os
   trata como `<`, e o próprio `‹` é o glifo que a neutralização usa.
   *Implementação (M7-02, `src/bundle/fence.ts`):* regex efetiva
   `<\s*(?:[/\\]\s*)*untrusted-content\b[^<>\n\r\u2028\u2029]*>?` sobre visões só de detecção (NFKD sem
   `\p{M}`, sem Cc/Cf exceto `\t\n\r`, hífens `\p{Pd}` como `-`, mapa de sósias). Sequências ANSI
   têm três leituras (a CSI inteira some, só o introdutor some, nada some) e vale o que qualquer
   uma achar; na leitura crua um controle invisível vira espaço, porque o tokenizer do LLM separa
   nele. Troca dentro de uma CSI troca também o ESC/C1 dela por `␛`.
   Desvios do texto acima: `>` opcional, `[^<>]` sem fim de linha (#406), barras repetidas e `\`,
   NFKD no lugar de NFKC.
   O texto não muda; a fuga aparece com `‹ ›` no lugar de `< >`. O mapa de sósias é PARCIAL
   (letras do nome, barras, traços e espaço já encontrados). Riscos aceitos: sósia fora do mapa,
   entidade em três níveis (`&amp;amp;lt;`; a de dois níveis é tratada pela M7-05.1, abaixo) e
   sequências de terminal que não são CSI (OSC `ESC]…BEL`/`ESC]…ESC\`, `ESC(B` e afins), que só enganavam quem lê no terminal e
   desde o #372 saem inertes, com o ESC visível. Tratada (#358): a entidade partida por algo que
   some numa leitura, nas duas direções. Cada leitura vale como está e também decodificada num
   nível, DEPOIS de tirar CSIs, invisíveis e marcas, na visão dobrada: `&lt` + `ESC[` +
   `;untrusted-content` e `&l` + ZWSP + `t;` viram `<`. A leitura sem decodificar é a do terminal,
   que não decodifica entidades: em `<ESC[untrusted-content&shy;x` o `&shy;` é texto e o nome acaba
   ali, então é tag. Na visão decodificada, a entidade de invisível vale das duas formas: some
   (`untru&shy;sted` é o nome) e separa como espaço (`&lt;/untrusted-content&shy;x` é tag). E, quando as
   entidades decodificadas trazem ESC/C1, as leituras rodam também sobre o texto já decodificado:
   `\u009b&#x3e;m…` (a entidade como parâmetro de CSI) e `&#27;[` (a entidade como introdutor). A
   troca cai no `&`: a entidade de `<` ou `>` some inteira; outra (o `&#x3` de `&#x3` + ZWSP + `c;`)
   fica, e só o `&` é trocado. Nenhum leitor real compõe as duas coisas, mas a matriz e o oráculo
   cobrem as duas ordens. A decodificação da fence é de UM nível em todos os caminhos:
   `&#38;lt;` (a entidade de `&`) vira `&lt;` e para, como `&amp;lt;` (LOW-3 da revisão do #358;
   antes, um caminho decodificava dois níveis). O `＆` (U+FF06) e o `﹠` (U+FE60) viram `&` na
   NFKD e entram no atalho do texto comum. Riscos aceitos, confirmados na
   [#406](https://github.com/valleyinc/redmine-context/issues/406):
   - Composições de três etapas (L1/L2 da revisão do #358), como a entidade de ESC partida por um
     invisível (`&#2` + ZWSP + `7;[0m`: tirar o invisível, decodificar e ler como terminal). Nenhum
     leitor real faz as três; a matriz cobre duas etapas.
   - Letra, sósia ou acento colado ao fim do nome (`untrusted-contenté`, `untrusted-contentе` com e
     cirílico, `untrusted-contentｓ`): é outra palavra, como `untrusted-contents`, que já passa
     intacto (`LEGIT_TEXTS`). O oráculo e o detector concordam. Entidade de letra (`&#xe9;`) é outra
     coisa: o terminal mostra o `&`, que acaba o nome, e os dois veem a tag.
   - O mesmo invisível sumindo no nome e separando depois dele (`<untru&shy;sted-content&shy;x>`).
     Nenhuma visão única o pega, nem o oráculo: só um leitor que tratasse o mesmo invisível de dois
     jeitos veria a tag. Literal, o invisível ainda sai visível na fence (#372); como entidade, fica
     o texto `&shy;`.
   - O leitor que tira todo controle mas deixa o corpo da CSI (hífen suave no nome e `ESC[0m`
     depois dele). A `neutralizeFence` sozinha não o pega, mas na fence o controle e o invisível
     literais saem visíveis (#372), e esse leitor não recebe o que teria de tirar. Uma leitura a
     mais custava 25% no pior caso de 8 MiB. Por isso a saída da `neutralizeFence` só é segura
     depois do `visibleControls`, como fazem `fenceSection`, `fenceInline`, `fenceBlock` e
     `oneLine`; um ponto de chamada novo precisa fazer o mesmo.
   - VT, FF, NEL e FS/GS/RS depois do nome: a dobra os tira ou a leitura crua os faz espaço, então
     a tag passa por eles e o `>` de depois também é trocado. Só cosmético; na fence, todo fim de
     linha já vira `\n` antes da neutralização.
   Tratados na #406: depois do nome, a tag não atravessa LF, CR, LS e PS, então o `>` de outra
   linha fica como está. E cada trecho de dois ou mais caracteres que nem a tag nem uma entidade
   leem, na expansão da NFKD, vale um caractere na visão: U+FDFA (18 caracteres) vira 1, e U+3316
   (`キロメ-トル`) vira `キ-ト`. Com 16 MiB de U+FDFA hostil, o pico de memória caiu de 2,3 GB para
   0,8 GB, e o tempo de 4,0 s para 1,4 s. A expansão feita só de caracteres relevantes (`㎯` vira
   `rad∕s2`, 6 vezes) segue; no texto extraído, o teto da seção (#369) limita o pico.
   *Entidades no MD (M7-05.1, `decodeEntities`):* o Markdown mostra `&quot;` como `"`, `&amp;`
   como `&` e as demais entidades conhecidas decodificadas; o JSON segue com o valor cru. A
   decodificação é de UM nível, como no navegador (`&amp;lt;` vira `&lt;`, que a detecção ainda
   pega), e é OPT-IN no ponto de chamada: só o texto do Redmine passa por ela (assunto,
   descrição, custom fields, notas e alterações de journal, nomes, tipo de relação, tracker e
   assunto da sub-issue, nome e descrição do anexo, e assunto, status e responsável na busca),
   pelo `redmineLine` (decodifica e achata), pelo `oneLine` ou direto antes da montagem: na
   descrição, antes do `fenceSection`; nas notas, antes do `quoteLines`. A fence
   (`fenceSection`, `fenceBlock`, `fenceInline`) não decodifica. O porquê: o texto extraído de
   anexo não é HTML do Redmine (um `.html` com `&lt;div&gt;` viraria `<div>`), o OOXML já passa
   pelo `unescapeXml` (decodificar de novo transformaria o `&amp;lt;` do XML em `<`), e a
   consulta é digitada pelo usuário; nossos textos (`baseUrl`, caminho de artefato, hint) também
   ficam crus. Esquecer um ponto de chamada é seguro: a entidade sai crua e a detecção dobrada a
   pega. Ordem: decodificar → achatar/citar → neutralizar → prefixar. A ordem é segura porque a
   entidade que decodifica para fim de linha (`&#10;`, `&NewLine;`, NEL, LS, PS) vira espaço:
   nenhuma entidade cria linha nova, e a contagem de `\n` do `fenceSection` não muda. Ficam cruas
   a entidade sem `;` (`AT&T`, `?a=1&copy=2`), o nome desconhecido e a numérica que não é
   caractere (`&#0;`, surrogate, acima de U+10FFFF). Também fica crua a numérica que seria
   controle (`\p{Cc}`, exceto `&#9;`), formato (`\p{Cf}`: bidi, U+00AD, U+FEFF e as Unicode
   Tags, que contrabandeiam ASCII invisível), ignorável (`\p{Default_Ignorable_Code_Point}`),
   uso privado ou não-caractere: a entidade não fabrica o ESC que limpa a tela, o RLO que
   inverte o texto nem a mensagem escondida em Tags. São as mesmas classes que a dobra da
   detecção descarta. As nomeadas de invisível (`shy`, `zwj`, `zwnj`,
   `ZeroWidthSpace`, `NoBreak`) saem da tabela pelo mesmo motivo. Trocas aceitas: emoji composto
   via entidade sai parcial (`&#x1F469;&#x200D;&#x1F4BB;` vira `👩&#x200D;💻`, porque ZWJ e
   U+FE0F ficam crus; o Redmine quase sempre manda o emoji cru), e o não atribuído (`\p{Cn}`)
   decodifica: um Cf atribuído em versão futura do Unicode passaria num runtime antigo. A tabela é a das nomeadas
   comuns (delimitadores, aspas, espaços, traços, tipografia e os acentos do português e do
   espanhol), separada da tabela da detecção, que guarda valores dobrados. Nenhum rótulo nosso
   dentro do bloco tem `&`. Linear em tempo e memória: laço de `indexOf('&')` com a saída unida
   por janela.

   Na descrição e nas notas, a entidade dentro de código fica literal, como o Redmine a mostra
   (#373, `decodeEntitiesOutsideCode`). Código é a união das leituras (#404, #419):
   - Textile e CommonMark com as quebras do Redmine (CRLF e CR; LS e PS só no CommonMark);
   - CommonMark com as quebras que o bloco mostra (NEL, VT e FF viram linha);
   - Textile sem os controles: o `flush_left` do redcloth3 apaga todo Cc, C1 e NEL incluídos,
     logo depois de trocar CR e tab e de esvaziar a linha só de espaço;
   - Textile sem os comentários HTML: o `remove_html_comments` os apaga depois, e a linha do
     comentário fica vazia;
   - CommonMark como o Redmine o lê: o CR solto some, LS e PS não quebram a linha e o span de
     crases não atravessa parágrafo.

   Assim o recuo não esconde um `<pre>` do Textile, e um NEL não fecha uma fence que o Redmine
   mostra aberta. Em cada leitura, é código:
   - fence de crases ou tis, `<pre>`/`<code>`, span de crases, `@...@` do Textile e bloco
     indentado de 4 colunas depois de linha em branco, heading, linha de fence, `---` ou
     sublinhado setext (#404, #419);
   - `<kbd>`, `<notextile>` e o atalho `==...==` do Textile: o redcloth3 escapa o conteúdo de
     toda OFFTAG (`code|pre|kbd|notextile`), o que foi confirmado rodando o formatador do Redmine
     6. Como no `OFFTAG_MATCH` dele, a tag vale só em minúsculas e com `\b` depois do nome
     (`<kbd/>`), a abertura vai até o primeiro `>`, o fechamento tem a mesma caixa (`</KBD>` não
     fecha `<kbd>`) e o aninhamento conta como no `rip_offtags` (#419);
   - na citação do CommonMark, a linha com recuo de 4 colunas depois do `> ` (`>     x`) e o
     recuo logo depois da citação (#413);
   - nos contêineres do CommonMark (#419), a fence e o recuo de 4 colunas depois de `>` e de
     marcador de lista, aninhados em qualquer ordem, e também na linha de continuação do item
     (`- a` e, na linha seguinte, `    ~~~`), com recuo de 4 colunas ou mais e até 3 além do
     conteúdo do item;
   - o recuo do Textile (#419): 1 ou mais espaços depois de linha em branco, num bloco que não
     começa com `#`, `*` ou `>`, até a linha sem recuo depois de linha em branco, porque o
     `hard_break` do Redmine junta as linhas seguintes ao `<pre><code>`. A citação fecha o bloco,
     porque o `block_textile_quotes` roda antes do `blocks`: o bloco seguinte é comum se começa
     sem `>` ou, depois de linha em branco, recuado. A linha cujo `>` está dentro de OFFTAG não é
     citação, porque o `rip_offtags` roda antes e a esconde (`x <code>y` e `> a</code>`);
   - tudo de `<palavra` até o `>`, que o `escape_html_tags` do Textile escapa até na tag
     permitida (palavra ASCII: `<ç` decodifica) (#419);
   - o recuo logo depois do fim de bloco HTML do CommonMark que acaba numa linha (`<pre>`,
     `<script>`, `<style>`, `<textarea>`, comentário, `<?`, `<!X`, CDATA), e a fence que um
     `<pre` no meio do parágrafo escondia do scanner (#419).

   Essas formas são passadas à parte, que só acrescentam trechos: dentro do scanner das leituras,
   um `==` da prosa casava com um `==` dentro da fence seguinte e escondia a abertura dela.

   Na dúvida, não decodifica, e isso é deliberadamente assimétrico, porque o bundle não sabe o
   formatador do projeto:
   - num projeto Textile, ficam literais formas só do CommonMark: o recuo de 4 colunas onde o
     Textile o mostra decodificado (sem linha em branco antes, ou num bloco que começa com `*`,
     `#` ou `>`) e a continuação recuada de item de lista;
   - num projeto Markdown, ficam literais formas só do Textile (#419): o `<` solto na prosa
     (`se a <b então &lt;x&gt;`), o parágrafo ou a lista recuados depois de linha em branco e a
     linha sem recuo que o `hard_break` junta ao recuo;
   - ficam literais, embora o CommonMark os mostre decodificados, o conteúdo de `<kbd>` e
     `<notextile>`, o `==...==` (que vai até o próximo `==`, mesmo em outro parágrafo, como no
     redcloth3), a linha recuada que continua um parágrafo citado e o recuo depois de um tab no
     `>` (2 colunas no CommonMark);
   - ficam literais, embora os dois formatos os mostrem decodificados, o `@...@` (o Redmine 6.1.3
     mostra a entidade dele decodificada, #419) e o `==...==` com um `=` antes da quebra de linha,
     que o Textile não casa.

   Sobremarcações conhecidas da #419, todas do lado seguro: o recuo depois da linha só de espaço
   que o comentário apagado deixa (o Redmine não a vê vazia) ou de duas linhas vazias que a
   remoção junta (o recuo abre outro bloco e o `strip!` o tira); o que muda de par de crases
   quando a leitura do CommonMark corta o parágrafo num item de lista ou numa mudança de nível de
   citação, onde o Redmine o continua; a fence dentro de bloco HTML; o texto depois do `~~~` que
   fecha uma fence escondida por um `<pre` no meio do parágrafo, que o scanner toma por abertura;
   o recuo depois de bloco HTML em item de lista, contado a partir de 4 colunas, sem somar a
   largura do item; na fence da linha de continuação, a largura mínima do item (o recuo menos
   3), que deixa a fence seguir em linhas que o CommonMark já tirou do item; a linha sem `>` que
   o CommonMark lê como continuação preguiçosa da citação (`> - a` e `    ~~~`); a lista dentro
   de citação, que não acaba na linha só com `>`; e o recuo depois da citação escondida por uma
   OFFTAG que abre no início da linha (`<pre>y` e `> a</pre>`), cujo bloco o Redmine pula como
   HTML.

   Resíduos conhecidos, em que o Redmine mostra a entidade literal e o bundle a decodifica: URL
   autolinkada (#426); span de crases que atravessa tabela, bloco HTML ou tag inline (#427);
   recuo depois de bloco de uma linha, de item vazio ou de item largo e, na continuação do item,
   a fence fechada com recuo menor que o do item, a fence de recuo 2 ou 3 fechada sem recuo, o
   item aberto dentro de trecho já marcado e o tab seguido de espaços depois do marcador (#428);
   OFFTAG antes do recuo do Textile e `notextile` sem fechamento (#429); espaço Unicode depois do
   recuo e `\&` (#430). Todos são anteriores à #419 e foram achados na revisão dela com o
   oráculo.

   Fence ou tag sem fechamento vai até o fim do valor, a varredura é linear e nenhuma regex
   empilha retrocesso por caractere: 16 MiB não estouram a pilha (#419). Custo das leituras: em
   texto comum, até 1,3 vez o tempo da M7 e a mesma memória; em 16 MiB hostis, até cerca de 4
   vezes o tempo (linhas curtas) e 3 vezes o pico de memória (cerca de 860 MiB com controle,
   comentário e CRLF em toda linha, #431). `bc.`/`pre.` não são código: o redcloth3 do Redmine
   não tem esses blocos e mostra `bc. &lt;x&gt;` como `bc. <x>`.
   Exceção deliberada: a fuga `&lt;/untrusted-content&gt;` dentro do código sai neutralizada
   (`‹/untrusted-content›`). O controle,
   o C1 e o bidi que já chegam CRUS da API ou de anexos, sem entidade, são tratados à parte (#372, abaixo).
   *Controle e formato crus no MD (#372, `visibleControls`):* o que chega cru da API, do anexo
   `.txt` ou do `unescapeXml` do OOXML não sai cru no Markdown, nem dentro do bloco nem fora dele
   (`oneLine`). O MD vai para o LLM, para arquivo e para o `cat`, e ali `ESC[8m` esconde texto,
   OSC 52 escreve na área de transferência, OSC 8 disfarça link, BS apaga o `> ` da citação e o
   RLO inverte a linha. A regra por classe:
   - **ESC, CSI, OSC, DCS e C1**: o ESC e o C0 viram o glifo de Control Pictures (`␛`, o mesmo da
     `neutralizeFence`) e o resto da sequência fica como texto (`␛[8m`, `␛]52;c;…␇`). O C1 não tem
     glifo próprio e sai como `\u{9b}`. Não se remove a sequência inteira (como faz o
     `terminalLine` do #368 na TUI): o leitor vê que havia uma sequência e qual era.
   - **BEL, BS e DEL**: `␇`, `␈` e `␡`. Remover apagaria a evidência; espaço esconderia a tentativa.
   - **Demais Cc, exceto `\t` e `\n`**: os fins de linha (`\r\n`, `\r`, VT, FF, FS, GS, RS, NEL,
     LS e PS) viram `\n` ANTES da neutralização, por entrada do `fenceSection` e no `fenceInline`: a quebra que o
     autor quis continua quebra (só a descrição e o texto de anexo chegam com ela; o resto já
     passou por `flatten` ou `quoteLines`), e a contagem de `\n` que acha cada entrada não muda.
     O resto do C0 vira o glifo `U+2400 + código` (`␀`, `␁`…).
   - **Bidi, Unicode Tags e os demais Cf**: `\u{202e}`, `\u{e0049}`, `\u{200b}`, `\u{ad}`,
     `\u{feff}`. Glifo genérico perderia qual era; o código diz ao LLM exatamente o que havia, e a
     mensagem escondida em Tags fica exposta como código, não como texto que ele leia sem ver.
   - **Default_Ignorable fora do Cf e surrogate solto**: o mesmo `\u{…}`. Entram os seletores de
     variação (FE00–FE0D e os U+E0100–E01EF, que contrabandeiam bytes atrás de um emoji), os
     preenchedores Hangul, o CGJ, os seletores mongóis, U+17B4/17B5 e os reservados ignoráveis
     (U+FFF0–FFF8 e o resto do bloco de Tags, U+E0000–E0FFF): as mesmas classes que a dobra da
     detecção já descarta. O surrogate solto viraria U+FFFD na gravação e perderia o que era.
   - **Barra do autor**: uma sequência de `\` antes de `u{` ou de um caractere escapado dobra.
     O `\u{202e}` digitado sai `\\u{202e}` e o RLO real sai `\u{202e}`: o nosso é sempre o de
     barra ímpar, e o autor não forja um invisível que não havia. Barra comum não muda.
   - **ZWJ (U+200D), FE0E e FE0F**: crus só onde compõem (#394), olhando o texto original. O
     seletor fica depois de um `\p{Emoji}` que não seja tom de pele; num dígito, `#` ou `*`, só
     no keycap (`1️⃣`). O ZWJ fica entre dois `\p{Extended_Pictographic}` (tom de pele ou FE0F
     pode vir antes dele: `👩🏽‍💻`, `❤️‍🔥`, `🏳️‍🌈`) e, nas escritas índicas (`sc`, sem danda nem
     dígito), só junto ao virama (`क्‍ष`, `র‍্য`, `ශ්‍රී`). Fora disso, ou a partir do segundo
     seguido, saem como `\u{…}`: uma fileira deles atrás de texto era canal escondido de ~1,6
     bit por caractere. Lookbehinds de até 2 code points: linear. Risco residual aceito: a
     escolha entre nada, FE0E e FE0F depois de cada emoji, e ZWJ ou nada entre pictográficos,
     ainda carregam até ~2,3 bits por pictográfico (seletor e ZWJ se somam; ©, ™ e os
     indicadores regionais também são portadores), e ZWJ ou nada antes e depois de um virama,
     2 bits por virama (o virama e a letra vizinha não precisam ser da mesma escrita); medido
     com todas as sequências de até 4 invisíveis, sem fileira ilimitada nem invisível cru junto
     de texto latino. O LLM não lê isso como texto, então serve a marca d'água, não a injeção. Trocas aceitas: o ZWJ índico no fim da palavra (meia-forma isolada
     `ক্ষ্‍`, chillu legada do malaiala) e o ZWJ das escritas árabe e khmer saem como
     `\u{200d}`, como o ZWNJ já saía; as bandeiras de subdivisão (🏴 + Tags) saem com os Tags em
     `\u{…}`, pela regra dos Tags. O ZWNJ (U+200C), legítimo em persa e nas escritas índicas, sai como `\u{200c}`.
   Ordem: fins de linha → neutralização → `visibleControls`. A troca vem DEPOIS da neutralização
   para a tag partida por CSI continuar com `‹ ›` (`‹␛[0m/untrusted-content›`), e não cria tag:
   cada caractere trocado já era espaço ou sumia em alguma leitura da detecção, e o glifo e o
   `\u{…}` não são espaço nem começam o nome da tag; a barra dobrada também não. Linear: uma
   regex só, sem backtracking (a sequência de barras só casa do início, por lookbehind, então
   1 MiB de `\` não vira quadrático), e um `replace` com dicionário pré-montado; 1 MiB hostil
   (BEL, ESC, C1, RLO, Tags, seletores) leva dezenas de ms, 32 MiB alguns segundos, na mesma
   ordem da neutralização. O JSON segue cru: é dado estruturado, o consumidor decide como
   mostrar, e mudar o valor quebraria o contrato da 1.x. No terminal quem limpa é a CLI (#389):
   com o stdout num TTY, `issue` e `last` passam o bundle (MD ou JSON) pelo `terminalBundle`: todo
   controle menos LF e tab vira espaço (inclusive o C1 cru do JSON) e o corpo da sequência fica
   como texto, a mesma postura de mostrar a evidência. Apagar a sequência até o terminador, como
   faz o `terminalLine` numa linha, esconderia do leitor o texto entre um `\u009D` e o `\u009C`
   (que seguiria cru num pipe para o LLM). Em pipe, arquivo e `--out` a saída segue byte a byte
   igual. Trocas aceitas: o texto cresce até 8
   vezes no pior caso (um Cf como o RLO vira os 8 caracteres de `\u{202e}`), e por isso uma
   seção acima de ~64 MiB só de invisíveis estoura o limite de string do V8 (`RangeError`, sem
   bundle; o texto extraído tem o teto da seção desde a #369, mas descrição e notas seguem sem
   teto); um hífen suave ou BOM legítimo
   aparece como `\u{ad}`/`\u{feff}`; um ANSI legítimo (log colado) passa a mostrar `␛[31m`; e um
   `\u{` digitado ganha uma barra a mais. Riscos residuais aceitos (revisão fft-security do
   #391), todos inertes: o glifo de Control Pictures digitado (`␛[31m`) não se distingue do ESC
   real; outra grafia do escape (`\u202e`, `\x1b`) não dobra a barra, só `u{` dispara; e a
   paridade da barra vale no MD cru que o LLM lê, não no renderizado, onde `\\` vira `\` (nome
   fora de bloco, ou trecho de bloco depois de uma linha em branco).
   *HTML ativo fora de bloco (#380):* desde o #273 o `oneLine` decodifica `&lt;`, e um nome fora
   de bloco (Metadados, cabeçalho do journal) com `&lt;h2&gt;` saía como `<h2>`: num renderizador
   com HTML (preview do VS Code, GitHub) forjava títulos, quebrava a lista ou, com `&lt;!--` no
   projeto e `--&gt;` no autor do journal, escondia tudo entre os dois. O `oneLine` agora
   decodifica, achata, neutraliza e, por último, troca todo `<` restante por `&lt;`. A escolha foi
   reescapar, não deixar de decodificar `lt`/`gt`: o `<` CRU que já chega da API (`<h2>` digitado
   no nome do projeto) também abriria tag, e só a troca na saída cobre as duas origens e todas as
   grafias da entidade (`&lt;`, `&LT;`, `&#60;`, `&#x3c;`, `&#X3C;`) sem uma lista a manter. A
   dupla codificação `&amp;lt;` decodifica um nível e já sai como o texto `&lt;`, que o
   renderizador mostra como `<` sem abrir tag. O `>` fica decodificado: sozinho, no meio da linha,
   não abre tag. A troca vem depois da neutralização, que já trocou os delimitadores da fence
   por `‹ ›`, então não muda a detecção. Dentro do bloco nada muda: o `redmineLine` e a
   descrição continuam decodificando `<`, porque ali o texto é dado declarado e a fence é o
   limite. O teste de propriedade (`fence-property.test.ts`) recusa `<[A-Za-z!/]` nas linhas
   fora de bloco cujo valor vem do Redmine. O bundle JSON segue cru.
3. **Dois níveis de confiança**: nomes de enumerações que só o admin define (status, tracker,
   prioridade) podem ficar fora da fence. Nomes que usuários ou gerentes editam (usuário,
   projeto, versão, categoria, custom field) passam por sanitização (uma linha, sem caracteres
   de controle ou bidi, tamanho limitado, fuga neutralizada) quando saem fora da fence, e
   nunca são marcados como confiáveis.
4. **Nomes, nunca números**: some o `(#id)`. O que não puder ser resolvido aparece como texto
   neutro ("usuário removido", "(valor não resolvido)"). Referências que as pessoas usam
   aparecem de forma discreta: `#123 — assunto` para issue e `arquivo.mp4 (id 2002)` para anexo,
   porque a tool `get_attachment_text` precisa desse id.
5. **Resolução em camadas, sempre com degradação**: payload da issue → enumerações da
   instância → memberships do projeto → versões e categorias do projeto → `/users/:id`, com
   concorrência e tempo limitados → assuntos das issues relacionadas numa só chamada. 401, 403
   e 404 nunca derrubam o bundle. A busca na rede fica em `src/client`, numa única função do
   core usada pelo bundle e pela TUI. A renderização em `src/bundle` continua pura.
6. **Memoização**: só sucesso é guardado, com TTL. Falha tenta de novo depois de um intervalo
   curto. A chave inclui a instância e um hash da credencial, porque a visibilidade de usuários
   depende do papel. De usuários e memberships só se guarda `{id, nome}`; resposta crua nunca é
   persistida.
7. **JSON 1.1, só aditivo**: `*_display` ao lado de `old_value`/`new_value`, `value_display` em
   custom field, `subject` em pai e relações. Os campos da 1.0 continuam iguais. O determinismo
   passa a valer para "mesmo estado + mesmas resoluções".
8. **Chave da camada issue do cache (substitui o item 3 do ADR-004)**: quando essa camada for
   ligada, a chave será
   `(instance_hash, credential_hash, issue_id, updated_on, format, lang, schema_version, tool_version)`,
   com TTL menor ou igual ao dos dicionários. A credencial entra na chave pelo mesmo motivo do
   item 6: nomes resolvidos por uma credencial não podem ser servidos a outra. Renomear um
   usuário ou status não muda o `updated_on` da issue. A alternativa aceita é guardar só a
   issue normalizada e renderizar de novo a cada chamada.
9. **Idioma no core**: catálogo de rótulos próprios em pt-BR, en e es, com o idioma como entrada
   das funções do core. Precedência: variável de ambiente > config > pt-BR. Conteúdo da
   instância não é traduzido.
   *Datas (M7-05.2, `src/i18n/dates.ts`):* o Markdown mostra as datas no formato do idioma
   (`30/11/2026 14:05`), via `Intl.DateTimeFormat`, no fuso de `timeZone` (opcional; ausente é o
   do sistema). Início e prazo são datas puras, formatadas em UTC, sem mudar de dia. Espaço
   especial do ICU vira espaço comum. O JSON continua em ISO. As horas não levam offset: uma linha
   `Fuso` nos Metadados declara o nome IANA resolvido (`UTC`, `America/Sao_Paulo`), porque no MCP
   vale o fuso da máquina do servidor. Fuso inválido lança `RangeError` antes de qualquer request.
   Nas alterações de journal, `start_date`/`due_date` válidos saem no formato do idioma; o
   critério é a regex `YYYY-MM-DD` mais a volta ao ISO (`2026-02-30` não passa) e o valor
   inválido sai como veio. Desde a M7-03.3 as duas formas ficam dentro do bloco do journal, com
   o resto da linha: a exceção `trusted: true`, que deixava a data válida fora da fence, deixou
   de existir no bundle.
   *Interpolação e plural (M7-05.3, `t(chave, vars, locale)`):* `{nome}` no rótulo recebe
   `vars.nome`, numa passada só: o valor inserido não é reinterpolado, e variável ausente ou
   herdada do prototype (`{constructor}`) fica literal. Rótulo com plural é um objeto com uma
   forma por categoria do `Intl.PluralRules` (`one`, `other`...), escolhida por `vars.count` nas
   regras do idioma do texto; `other` é a reserva. No pt o 0 cai em `one`, por isso o render
   nunca pede plural com 0. Tamanho do anexo (`{size} bytes`), atraso da relação
   (`atraso: {days}d`) e rodapé (`Empacotado por redmine-context v{version}.`) saem do catálogo
   como templates, com a saída igual à de antes: `bytes` e `d` ficam sem plural. As referências
   também são templates completos, com a palavra e o `#id` (ou o tipo) juntos: `issue #{id}`,
   `campo #{id}`, `Anexo #{id}`, `Anexo {name}` e `Relação ({type})`; a ordem das palavras é do
   idioma. Os títulos também (#375): `Issue #{id}`, `Journal #{id}` e `Anexo #{id}`; a marcação
   Markdown (`#`, `###`, `**`) fica no código. Um teste troca o catálogo pt-BR por um de teste
   (`vi.mock`) e prova que a saída muda.
   *Custom fields vazios (M7-05.3):* no Markdown, o campo vazio sai do bloco e entra numa linha
   `_N campos vazios omitidos_`, fora dele. Vazio é o que fica só com espaço em branco do JS
   depois de decodificar as entidades e achatar cada item: `null`, `''`, espaços, quebras,
   `&nbsp;` e lista sem item visível. ZWSP, Unicode Tags e controles C0 não são espaço em
   branco e continuam aparecendo: o lado seguro é mostrar. Troca aceita: o leitor (e o LLM)
   perde QUAIS campos estavam vazios, fica só a contagem; o JSON preserva todos.
10. **MCP prompts como API pública**: os slash commands vêm de prompts MCP, agnósticos de
    harness, com nomes em inglês e congelados como os das tools (`issue`, `last`, `search`).
    Novo argumento opcional é mudança minor; renomear, remover ou tornar um argumento
    obrigatório é major. O conteúdo do Redmine entra no prompt cercado e depois das nossas
    instruções.

## Consequências

- (+) O bundle se lê sem decifrar números, com a mesma proteção contra prompt injection e muito
  menos ruído.
- (+) Uma única fonte de nomes para o bundle, o JSON e a TUI.
- (+) Os prompts funcionam em qualquer cliente MCP que os suporte; quem não suporta continua
  com as tools.
- (−) Mais chamadas à instância por issue, limitadas por memo, concorrência e orçamento de tempo.
- (−) O mesmo estado da issue pode gerar bundles diferentes conforme as permissões da credencial.
- (−) Nomes de prompts e argumentos passam a ser contrato público.
