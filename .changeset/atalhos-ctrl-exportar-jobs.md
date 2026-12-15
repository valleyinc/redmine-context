---
'redmine-context': patch
---

**Atalhos da TUI mudaram (#392, #407): exportar agora é `Ctrl+O` (no detalhe) e o painel de jobs é `Ctrl+T` (na home e no detalhe).** As teclas `e` e `t` sozinhas, minúsculas ou maiúsculas, não fazem mais nada: a letra solta disparava a ação por engano, e a maiúscula também dispara com o Caps Lock ligado, porque o terminal não distingue Shift de Caps Lock. Nenhum dos dois dispara com a busca aberta. `Ctrl+E` ficou de fora porque o terminal integrado do VS Code no Windows e no Linux a captura ("Ir para arquivo"). A tela `?`, os rodapés, a dica do cabeçalho da Home e o README mostram as teclas novas.
