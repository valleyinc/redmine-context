---
'redmine-context': patch
---

TUI sem sequências de terminal vindas do Redmine (#389): assunto, status, prioridade, nomes, nome de anexo, descrição e notas passam pelo `terminalLine` antes de chegar à tela, na lista, na busca, no seletor de status e no detalhe. Um OSC 52 (escrita na área de transferência) ou um OSC 8 (link forjado) num assunto, num anexo ou numa nota não chega mais ao terminal. Descrição e notas são limpas linha a linha e mantêm as quebras; `\r`, NEL e os separadores LS/PS viram linha nova. O export da TUI continua gerando o mesmo bundle da CLI. Novo `terminalLines(text)` no contrato público: a versão multilinha do `terminalLine`.
