---
'redmine-context': minor
---

Bundle inerte no terminal (#389): com o stdout num TTY, `issue` e `last` trocam por espaço todo caractere de controle do bundle (Markdown ou JSON), menos LF e tab: ESC, BEL, o `\r` solto e o C1 de 8 bits que o JSON mantém cru. Assim OSC 52, OSC 8 e CSI vindos do texto do Redmine não ativam nada, e o corpo da sequência fica visível como texto, sem esconder nada do leitor. CRLF vira LF; bidi, Unicode Tags e demais invisíveis saem (ficam o ZWJ e os seletores de emoji); indentação e o JSON válido ficam. Em pipe, arquivo e `--out` o bundle sai byte a byte igual. Novo `terminalBundle` no core.
