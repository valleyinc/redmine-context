---
'redmine-context': patch
---

TUI: resíduos de terminal do #389 (#395). A lista "minhas issues" e a busca descartam o item cujo `id` não é inteiro seguro, como uma string com OSC vinda de um servidor hostil. O `terminalLine` troca por espaço os preenchedores que desenham em branco sem ser espaço (Hangul U+3164, U+115F, U+1160, U+FFA0, o braille vazio U+2800 e U+17B4/U+17B5), que repetidos forjavam alinhamento; o texto coreano real não muda. O erro do login na tela "Validando" passa pelo `terminalMessage`. O `terminalView` documenta que limpa só os valores: as chaves de `Map` e de objeto são de consulta e a tela nunca as desenha.
