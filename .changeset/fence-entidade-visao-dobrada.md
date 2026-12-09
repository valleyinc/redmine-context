---
'redmine-context': patch
---

Fence `<untrusted-content>` (ADR-006, decisão 2): a neutralização de fuga decodifica as entidades HTML na visão dobrada, depois de tirar sequências ANSI, invisíveis e marcas, e também lê as sequências ANSI depois de decodificar. Assim pega a entidade partida por algo que some numa leitura (`&lt` + `ESC[` + `;`, `&l` + largura zero + `t;`) e a entidade que vira parâmetro ou introdutor de uma sequência ANSI (`&#x3e;`, `&#27;`). Segue linear; o texto legítimo passa intacto.
