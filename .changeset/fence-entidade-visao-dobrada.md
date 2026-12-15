---
'redmine-context': patch
---

Fence `<untrusted-content>` (ADR-006, decisão 2): a neutralização de fuga lê cada visão como está, como o terminal (que não decodifica entidades: `<ESC[untrusted-content&shy;x` é tag ali), e decodificada num nível depois de tirar sequências ANSI, invisíveis e marcas; também lê as sequências ANSI depois de decodificar. Assim pega a entidade partida por algo que some numa leitura (`&lt` + `ESC[` + `;`, `&l` + largura zero + `t;`), a entidade que vira parâmetro ou introdutor de uma sequência ANSI (`&#x3e;`, `&#27;`) e o `&` de largura cheia ou de forma pequena (`＆lt;`). A decodificação é de um nível em todos os caminhos (`&#38;lt;` fica, como `&amp;lt;`) e a troca não apaga texto de uma entidade partida que não é o delimitador. Segue linear e mais barata em texto hostil e em prosa com `&`; o texto legítimo passa intacto.
