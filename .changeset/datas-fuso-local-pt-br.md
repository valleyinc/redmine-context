---
'redmine-context': minor
---

Bundle Markdown com datas no formato pt-BR e no fuso local (#274): `30/11/2026 14:05` em "Criada em", "Atualizada em" e no cabeçalho de cada journal; início e prazo como data pura (`30/11/2026`), sem conversão de fuso. Uma linha `Fuso` nos metadados declara o fuso IANA usado. `timeZone` opcional em `MarkdownBundleMeta`, `fetchIssueBundle` e `fetchLastIssues` (default: fuso do sistema); fuso inválido lança `RangeError` antes de qualquer request. O JSON continua em ISO.
