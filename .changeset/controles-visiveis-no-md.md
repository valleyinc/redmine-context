---
'redmine-context': patch
---

Bundle Markdown sem caracteres de controle crus (#372): ESC, CSI, OSC, BEL, BS, DEL e os demais controles que chegam crus da API ou de anexos saem como glifos visíveis (`␛`, `␇`, `␈`, `␡`), e C1, bidi (RLO etc.), Unicode Tags e invisíveis saem como `\u{…}`, dentro dos blocos `untrusted-content` e nos nomes fora deles. Um `cat` do bundle não executa mais sequência de terminal (texto escondido, área de transferência, link disfarçado), e o leitor vê o que havia. Os fins de linha da descrição e do texto de anexo (`\r\n`, `\r` etc.) viram `\n`. Tab e o ZWJ dos emojis ficam. O bundle JSON não muda.
