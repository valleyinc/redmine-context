---
'redmine-context': patch
---

Texto de um servidor hostil não forja mais itens, alinhamento nem sequências na TUI (#395, resíduos do #389). A lista "minhas issues" passa a descartar o item cujo `id` não é inteiro seguro, como uma string com OSC; a busca já descartava e agora faz isso dentro do `toSearchListItem`. O `terminalLine`, usado pela TUI, pela CLI e pelo MCP, troca por espaço os preenchedores que desenham em branco sem ser espaço (Hangul U+3164, U+115F, U+1160, U+FFA0, o braille vazio U+2800 e U+17B4/U+17B5); o coreano moderno não muda. O erro do login nas telas "Validando" e "Colar api_key" passa pelo `terminalMessage`. O `terminalView` documenta que limpa só os valores: as chaves de `Map` e de objeto são de consulta e a tela nunca as desenha.
