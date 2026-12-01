---
'redmine-context': patch
---

Bundle Markdown: cada journal sai com o cabeçalho (data e autor) fora do bloco e as alterações e a nota num único bloco `untrusted-content`. Uma alteração por linha (`campo: antes → depois`), achatada numa linha só; a nota vem depois, citada linha a linha com `> ` em qualquer fim de linha, para não imitar uma alteração ou um título. Journal sem nota nem alteração mantém o placeholder, sem bloco vazio. Nomes de pessoas e projetos e datas inválidas fora de bloco (cabeçalho do journal e Metadados) saem numa linha só e com a tag neutralizada. A nota de topo explica as linhas citadas. O bundle JSON não muda.
