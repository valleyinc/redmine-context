---
'redmine-context': minor
---

MCP: a resposta da `get_attachment_text` passa a ter teto de 1 Mi caracteres, o mesmo do texto extraído no bundle Markdown, medido como o texto sai na fence (#421). Acima dele, o texto é cortado antes da fence, numa quebra de linha (ou no meio de uma linha, se a quebra guardaria menos da metade do teto, sem contar as linhas em branco logo antes dela), e uma nota fora da fence diz como pedir o texto completo: `get_issue_context` com `format: 'json'` e `extract_attachments: true`. Texto só de espaço e quebra, NEL e FS/GS/RS inclusive, sai como "sem texto disponível". Antes, 32 MiB de certos caracteres Unicode num anexo viravam 92 MB de resposta e de 1,5 a 5 GB de pico de memória no servidor MCP. `fitBlock`, `isBlank`, o tipo `QuoteFit` e `EXTRACTED_TEXT_MAX` passam a ser exportados pelo pacote, para a superfície MCP usá-los pela fronteira do core.
