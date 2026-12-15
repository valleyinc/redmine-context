---
'redmine-context': patch
---

**Atalhos da TUI mudaram (#392, #407): exportar agora é `Ctrl+O` (no detalhe) e o painel de jobs é `Ctrl+T` (na home e no detalhe).** As teclas `e` e `t` sozinhas não fazem mais nada: a letra solta disparava a ação por engano. O `Ctrl+T` não dispara com a busca da home aberta. Os atalhos de letra também não disparam mais quando combinados com Ctrl (por exemplo, `Ctrl+L` não faz logout na configuração). A tela `?`, os rodapés, a dica do cabeçalho da Home e o README mostram as teclas novas.
