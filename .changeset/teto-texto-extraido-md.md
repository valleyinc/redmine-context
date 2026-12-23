---
'redmine-context': patch
---

Bundle Markdown: o texto extraído de anexo passa a ter teto de 1 Mi caracteres (#369). O teto é medido como o texto sai, com o `    > ` de cada linha e os glifos dos controles. Acima dele, o texto é cortado numa quebra de linha e uma nota, fora da citação, avisa que o texto completo está no bundle JSON, que segue sem teto. Antes, 32 MiB de quebras viravam 192 MiB de Markdown, e 32 MiB de certos caracteres Unicode chegavam a 1,9 GB de pico de memória.
