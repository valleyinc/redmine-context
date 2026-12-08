---
'redmine-context': patch
---

Bundle Markdown com as entidades HTML literais dentro de código na descrição e nas notas (#373), como o Redmine as mostra: um relato de XSS com `&lt;script&gt;` num bloco de código não chega mais como `<script>`. Vale para fence de crases ou tis (```` ``` ````, `~~~`), `<pre>` e `<code>`, span de crases e `@...@` do Textile; fence ou tag sem fechamento vai até o fim do texto. Fora do código, a decodificação continua igual.

O que NÃO muda: os valores de uma linha (assunto, nomes, custom fields, alterações do histórico, anexos) decodificam como antes, e-mails e menções (`a@b.com`, `@ana`) não viram código, e `&lt;/untrusted-content&gt;` dentro do código continua neutralizado: sai como `‹/untrusted-content›`, não literal. Bloco indentado de 4 espaços e `bc.`/`pre.` do Textile ainda decodificam (#404).
