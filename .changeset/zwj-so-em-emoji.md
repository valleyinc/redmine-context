---
'redmine-context': patch
---

ZWJ e seletores de emoji crus só onde compõem (#394): no bundle Markdown, FE0E e FE0F ficam crus só logo depois de um emoji, e o ZWJ só entre dois pictográficos (tom de pele e FE0F podem vir no meio) ou entre letras de escrita índica. Fora disso, ou repetidos em seguida, saem como `\u{…}`, fechando um canal escondido atrás de texto comum. Emoji compostos (👩‍💻, 👩🏽‍💻, ❤️‍🔥, 🏳️‍🌈, bandeiras, keycap) e o devanágari com ZWJ continuam intactos. A nota de topo do bundle agora explica os glifos: `␛`/`␇` e `\u{…}` marcam controle ou invisível do original, e um `\u{` digitado pelo autor sai com a barra dobrada. O bundle JSON não muda.
