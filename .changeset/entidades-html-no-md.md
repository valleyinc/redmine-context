---
'redmine-context': patch
---

Bundle Markdown com entidades HTML decodificadas (#273): `&quot;` sai como `"`, `&amp;` como `&`, e as demais entidades comuns (aspas, espaços, traços, tipografia, letras acentuadas e as numéricas) saem como o caractere. A decodificação é de um nível só, como no navegador, e roda antes da neutralização da tag `untrusted-content`: `&lt;/untrusted-content&gt;` sai neutralizado. Entidade de quebra de linha vira espaço e não cria linha nova. O bundle JSON segue com o valor cru.
