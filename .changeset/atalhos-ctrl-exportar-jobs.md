---
'redmine-context': patch
---

TUI: exportar passa a ser `Ctrl+O` (no detalhe) e o painel de jobs `Ctrl+T` (na home e no detalhe), no lugar de `Shift+E` e `Shift+T` (#407). O terminal não distingue Shift de Caps Lock: com Caps Lock ligado, qualquer `e` ou `t` disparava a exportação ou os jobs. Agora a letra sozinha, minúscula ou maiúscula, não faz nada, e nenhum dos dois dispara com a busca aberta. `Ctrl+E` ficou de fora porque o terminal integrado do VS Code no Windows e no Linux a captura ("Ir para arquivo"). A tela `?`, os rodapés, a dica do cabeçalho da Home e o README mostram as teclas novas.
