---
'redmine-context': minor
---

Erros sem texto do servidor (#368): a mensagem de erro HTTP do client, do `login` e da validação da api_key traz só o status, sem o reason phrase, e a de JSON inválido não cita mais o trecho do corpo. No MCP, o `isError` das quatro tools (`get_issue_context`, `search_issues`, `get_last`, `get_attachment_text`) dá uma mensagem nossa para erro HTTP sem tipo próprio: status, tipo e o que fazer, com texto próprio para limite de taxa (429) e tempo esgotado (408); qualquer outro erro sai em uma linha, sem tag e sem HTML ativo. Novo `terminalLine` no core: tira CSI, OSC e DCS inteiros, troca controle por espaço, remove bidi, Unicode Tags e zero-width (mantém o ZWJ do emoji) e colapsa numa linha. Ele limpa o que vai ao terminal: as mensagens de erro e o aviso da busca na TUI, o stderr da CLI (erros, progresso e avisos do logger, onde um nome de anexo com OSC 52 ou OSC 8 chegava cru) e o log do servidor MCP.
