---
'redmine-context': patch
---

ZWJ e seletores de emoji crus só onde compõem (#394): no bundle Markdown, FE0E/FE0F ficam crus só depois de um emoji (num dígito, só no keycap) e o ZWJ só entre emoji ou junto ao virama das escritas índicas; fora disso saem como `\u{…}`, o que reduz o canal escondido atrás de texto a 1 a 2 bits por emoji. Emoji compostos, bandeiras, keycaps e conjuntos índicos ficam intactos. A nota de topo explica `␛`/`␇` e `\u{…}`. O JSON não muda.
