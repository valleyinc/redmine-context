---
'redmine-context': patch
---

Fence `<untrusted-content>` endurecida (ADR-006, decisão 2): a neutralização de fuga detecta atributos, prefixo sem `>`, barras sósias e `<\/`, sinais de largura cheia e `≮`, entidades HTML (numéricas de qualquer tamanho e as nomeadas invisíveis, de espaço ou de hífen), largura zero, controles e sequências ANSI, marcas combinantes, hífens e sósias de letras. A detecção usa uma visão normalizada (NFKD) e roda em tempo linear. Só os delimitadores da tag hostil mudam (para `‹`/`›`); o resto do texto passa intacto.
