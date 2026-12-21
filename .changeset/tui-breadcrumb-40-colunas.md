---
'redmine-context': patch
---

TUI em terminal estreito (#402). O breadcrumb fica sempre numa linha: quando o caminho não cabe, os títulos são cortados com reticência, do mais antigo para o da tela atual (`I… › Minhas issu… › Detalhe da issue`). O detalhe da issue cabe num terminal de 40×24. Na busca, o campo mantém o espaço depois de `Buscar:` e a mensagem de login cancelado quebra sem começar a linha com espaço.
