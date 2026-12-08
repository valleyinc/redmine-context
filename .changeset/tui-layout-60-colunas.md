---
'redmine-context': patch
---

TUI legível em 60 colunas (#392). O cabeçalho da home fica numa linha só: título e contagem inteiros, as dicas `/ busca · f filtro · Shift+T jobs` saem inteiras quando não cabem e um status de nome longo é cortado no limite de palavra, dentro dos colchetes. O rodapé da home ganha `f filtro`. No detalhe, "Criada" e "Atualizada" saem numa linha com data e hora no formato pt-BR e no fuso local (`01/01/2024 07:00`), também no cabeçalho de cada journal; em terminal estreito, "Atualizada" desce para a linha de baixo. O rodapé do detalhe vira `Shift+E exporta, Shift+T jobs, b volta.`, sem "Pressione" repetido. Exportar e abrir os jobs passam a pedir Shift+E e Shift+T: a letra solta disparava a ação por engano; a maiúscula chega igual em qualquer terminal, ao contrário de Ctrl+E/Ctrl+T, que alguns terminais e editores capturam. O divisor do seletor de status vira `-` no terminal legado do Windows.
