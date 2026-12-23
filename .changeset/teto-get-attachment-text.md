---
'redmine-context': patch
---

MCP: a resposta da `get_attachment_text` passa a ter teto de 1 Mi caracteres, o mesmo do texto extraído no bundle Markdown, medido como o texto sai na fence (#421). Acima dele, o texto é cortado antes da fence, numa quebra de linha (ou no meio de uma linha, se a quebra guardaria menos da metade do teto), e uma nota fora da fence diz como pedir o texto completo: `get_issue_context` com `format: 'json'` e `extract_attachments: true`. Antes, 32 MiB de certos caracteres Unicode num anexo viravam 92 MB de resposta e de 1,5 a 5 GB de pico de memória no servidor MCP.
