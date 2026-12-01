---
'redmine-context': patch
---

Bundle Markdown com datas no formato pt-BR e no fuso local (#274): `30/11/2026 14:05` em "Criada em", "Atualizada em" e no cabeçalho de cada journal; início e prazo como data pura (`30/11/2026`), sem conversão de fuso. `timeZone` opcional em `MarkdownBundleMeta` e em `fetchIssueBundle` (default: fuso do sistema). O JSON continua em ISO.
