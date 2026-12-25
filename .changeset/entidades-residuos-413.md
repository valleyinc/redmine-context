---
'redmine-context': patch
---

Bundle Markdown com as entidades HTML literais em mais lugares onde o Redmine 6.1.3 as mostra literais (#419), cada um conferido rodando o formatador dele: fence dentro de citação e de item de lista (o "Citar" do Redmine gera `> ~~~`), recuo do Textile de 1 ou mais espaços depois de linha em branco (até a linha sem recuo depois de linha em branco), o interior de qualquer tag no Textile (`<span title="&lt;b&gt;">`), `<kbd>` aninhado, recuo logo depois de sublinhado setext e de bloco HTML do CommonMark (`<pre>…</pre>`, comentário), a linha do comentário HTML que o Textile apaga, os controles que ele apaga antes de tudo, o CR solto que o CommonMark apaga, o LS que ele não quebra e o span de crases preso ao parágrafo. Antes, `&lt;script&gt;` nesses lugares chegava como `<script>`. Na dúvida, continua não decodificando. Uma linha de 8 MiB de `-` não estoura mais a pilha da regex.
