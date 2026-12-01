---
'redmine-context': patch
---

Bundle Markdown e busca com um bloco `untrusted-content` por seção (#272): relações, sub-issues e anexos saem num bloco cada, uma linha por item, com cada valor externo achatado numa linha. O texto extraído de anexo fica no bloco dos anexos, citado linha a linha com `> `, para não forjar a linha de outro anexo. A lista da busca ganha a nota de topo e põe a consulta e os resultados num único bloco; resultado sem assunto termina no responsável. A issue pai continua fora de bloco (só o número). O bundle JSON não muda.
