---
'redmine-context': patch
---

Bundle Markdown com as entidades HTML literais também no bloco recuado em 4 espaços (ou tab) depois de linha em branco ou título, a forma comum de colar log e stack trace (#404): `&lt;script&gt;` ali não chega mais como `<script>`. A continuação recuada de item de lista também fica literal (na dúvida, não decodifica). O que é código em qualquer leitura fica literal: um NEL antes de uma fence não a esconde mais, um NEL depois dela não a fecha antes do Redmine, e o recuo não esconde um `<pre>`. `bc.`/`pre.` do Textile continuam decodificando, de propósito: o Textile do Redmine não tem esses blocos e mostra a entidade decodificada. README ganha a seção "Conteúdo não confiável no bundle".
