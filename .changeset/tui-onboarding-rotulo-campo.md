---
'redmine-context': patch
---

Onboarding com o rótulo inteiro antes do campo (#409). Com uma URL, um usuário ou uma `api_key` comprida, o texto digitado quebra de linha sem colar no rótulo (`❯ http://…`, `❯ Usuário: …`, `❯ api_key: …`), e em 60 colunas o próprio rótulo não quebra mais no meio.
