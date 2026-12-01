---
'redmine-context': patch
---

Bundle Markdown com entidades HTML decodificadas no texto que vem do Redmine (#273): assunto, descrição, custom fields, notas e alterações do histórico, nomes, tipo de relação, tracker e assunto das sub-issues, nome e descrição dos anexos, e assunto, status e responsável na lista da busca. `&quot;` sai como `"`, `&amp;` como `&`, e as demais entidades comuns (aspas, espaços, traços, tipografia, acentos e as numéricas) saem como o caractere. A decodificação é de um nível só, como no navegador, e `&lt;/untrusted-content&gt;` sai neutralizado. Entidade de quebra de linha vira espaço e não cria linha nova.

O que NÃO muda: o texto extraído de anexos (no bundle e na tool `get_attachment_text`), a consulta digitada na busca e o bundle JSON continuam com o valor cru. Entidade que formaria caractere de controle, de direção do texto (bidi) ou invisível (`&#27;`, `&#8238;`, `&zwj;`, `&shy;`, Unicode Tags) também fica crua.
