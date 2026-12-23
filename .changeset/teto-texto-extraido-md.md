---
'redmine-context': patch
---

Bundle Markdown: o texto extraído de anexo passa a ter teto de 1 Mi caracteres, somados todos os anexos da issue (#369). O teto é medido como o texto sai, com o `    > ` de cada linha e os glifos dos controles, e é repartido entre os anexos: cada um tem ao menos 1/N, e o que os pequenos não usam vai aos maiores. Acima da sua parte, o texto é cortado numa quebra de linha (ou no meio de uma linha maior que ela) e uma nota, fora da citação, avisa que o texto completo está no bundle JSON, que segue sem teto. Antes, 32 MiB de quebras viravam 192 MiB de Markdown, e 32 MiB de certos caracteres Unicode, sozinhos ou espalhados por vários anexos, chegavam a 1,9 GB ou mais de pico de memória.
