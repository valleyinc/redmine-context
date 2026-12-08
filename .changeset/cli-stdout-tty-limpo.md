---
'redmine-context': minor
---

Bundle limpo no terminal (#389): com o stdout num TTY, `issue` e `last` tiram do bundle (Markdown ou JSON) as sequências de terminal que o texto do Redmine traga (OSC 52, OSC 8, CSI, as versões C1 de 8 bits que o JSON mantém cruas), além de bidi, Unicode Tags e demais invisíveis (ficam o ZWJ e os seletores de emoji); LF, tab e indentação ficam, CRLF vira LF e o controle solto vira espaço. Uma sequência sem terminador para no fim da linha: não esconde o resto do bundle. Em pipe, arquivo e `--out` o bundle sai byte a byte igual. Novo `terminalBundle` no core.
