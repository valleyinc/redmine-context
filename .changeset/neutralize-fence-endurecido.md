---
'redmine-context': patch
---

Fence `<untrusted-content>` endurecida (ADR-006, decisão 2): a neutralização de fuga detecta atributos, prefixo sem `>`, barras sósias e `<\/`, sinais de largura cheia e `≮`, entidades HTML (numéricas de qualquer tamanho e as nomeadas invisíveis, de espaço, de barra ou de hífen), largura zero, controles e sequências ANSI (inclusive as que engolem parte da tag), marcas combinantes, hífens, traços e um conjunto parcial de sósias de letras. A detecção usa visões normalizadas (NFKD) e roda em tempo linear. Só os delimitadores da tag hostil mudam (para `‹`/`›`); o resto do texto passa intacto.
