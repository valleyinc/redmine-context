---
'redmine-context': patch
---

Bundle Markdown sem HTML ativo fora dos blocos `untrusted-content` (#380): nos nomes e datas que saem fora de bloco (Metadados e cabeçalho do journal), todo `<` vindo do Redmine sai como `&lt;`, seja cru, seja de entidade (`&lt;`, `&LT;`, `&#60;`, `&#x3c;`). Num renderizador com HTML, `&lt;h2&gt;` no nome do projeto não vira mais título e `&lt;!--` não esconde o resto do documento. Dentro dos blocos o texto continua decodificado, e o bundle JSON não muda.
