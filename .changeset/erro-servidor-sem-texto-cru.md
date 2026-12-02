---
'redmine-context': patch
---

Erros sem texto do servidor (#368): a mensagem de erro HTTP do client e do `login` traz só o status, sem o reason phrase, e a de JSON inválido não cita mais o trecho do corpo. No MCP, o `isError` das quatro tools (`get_issue_context`, `search_issues`, `get_last`, `get_attachment_text`) dá uma mensagem nossa para erro HTTP sem tipo próprio (status, erro no servidor ou requisição recusada, e o que fazer); qualquer outro erro sai em uma linha, sem tag e sem HTML ativo. Na TUI, o aviso de busca degradada perde sequências CSI e caracteres de controle antes de chegar ao terminal.
