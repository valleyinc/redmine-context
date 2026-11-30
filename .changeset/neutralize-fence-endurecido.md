---
'redmine-context': patch
---

Fence `<untrusted-content>` endurecida (ADR-006, decisão 2): a neutralização de fuga agora detecta atributos, prefixo sem `>`, sinais de largura cheia, entidades HTML, caracteres de largura zero e formas que só casam após NFKC. Só os delimitadores da tag hostil mudam (para `‹`/`›`); o resto do texto passa intacto.
