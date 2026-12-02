---
'redmine-context': patch
---

Tool `get_attachment_text` sem texto extraído (#381): o motivo e a dica saem numa linha cada, achatados e neutralizados como os nomes fora de bloco no bundle. Um motivo vindo de texto externo (a mensagem de um erro da fila de extração, por exemplo) não forja linha, não fecha a fence `untrusted-content` e não abre HTML: todo `<` sai como `&lt;`. A dica passa a vir com o rótulo `Dica:`, para que o fim do motivo e o começo da dica não formem uma tag entre as duas linhas. O texto extraído e o bundle não mudam. O `oneLine` passa a ser exportado pelo pacote, para a superfície MCP usá-lo pela fronteira do core.
