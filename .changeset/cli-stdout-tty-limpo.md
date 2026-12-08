---
'redmine-context': minor
---

Bundle limpo no terminal (#389): com o stdout num TTY, `issue` e `last` tiram do bundle (Markdown ou JSON) as sequências de terminal que o texto do Redmine traga (OSC 52, OSC 8, CSI, as versões C1 de 8 bits que o JSON mantém cruas), além de bidi e Unicode Tags; LF, tab e indentação ficam e o controle solto vira espaço. Em pipe, arquivo e `--out` o bundle sai byte a byte igual. Novo `terminalText` no core.
