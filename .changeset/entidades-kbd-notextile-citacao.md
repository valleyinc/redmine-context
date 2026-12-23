---
'redmine-context': patch
---

Bundle Markdown: as entidades HTML agora ficam literais também em `<kbd>`, em `<notextile>` e no atalho `==…==` do Textile, como o Redmine as mostra (#413). O formatador do Redmine 6 escapa o conteúdo dessas tags, o que foi confirmado rodando-o. Como nele, a tag vale só em minúsculas, e `</KBD>` não fecha `<kbd>`. Valem também a linha de citação recuada em 4 colunas depois do `> ` (`>     &lt;x&gt;`), que é código no CommonMark, e o recuo logo depois de uma citação. Antes, `&lt;script&gt;` nesses lugares chegava como `<script>`. Na dúvida, não decodifica: a continuação recuada de um parágrafo citado também fica literal.
