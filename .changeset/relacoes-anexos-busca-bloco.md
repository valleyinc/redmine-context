---
'redmine-context': patch
---

Bundle Markdown e busca com um bloco `untrusted-content` por seção (#272): relações, sub-issues e anexos saem num bloco cada, uma linha por item, com cada valor externo achatado numa linha. O texto extraído de anexo fica no bloco dos anexos, citado linha a linha com `> ` (o sinal entra depois da neutralização), para não forjar a linha de outro anexo; texto extraído com centenas de milhares de linhas não derruba mais o bundle. A lista da busca ganha a nota de topo e põe a consulta e os resultados num único bloco; resultado sem assunto termina no responsável, e resultado com id inválido é descartado. Quando a busca por texto degrada, o Markdown mostra um aviso de texto fixo; o detalhe do erro continua em `warnings`. Filename com surrogate órfão não quebra mais a URL do anexo nem o download. A issue pai continua fora de bloco (só o número). O bundle JSON não muda.
