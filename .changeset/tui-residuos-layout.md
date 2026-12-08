---
'redmine-context': patch
---

TUI sem "Pressione" e sem sobreposição no detalhe (#399, resíduos da #392). Todos os rodapés e dicas seguem o padrão `tecla verbo, …` e só quebram entre pares, nunca entre a tecla e o verbo: boas-vindas (`Enter continua, ? atalhos, d doctor, c configuração, a aparência, q sai.`), configuração, doctor, atalhos, onboarding, erros da home (`r tenta de novo.`) e o login cancelado. O rodapé da busca aberta vira `Esc fecha a busca, ↑/↓ navega, Enter abre.`, sem a dica do filtro repetida. No detalhe, "Autor" e "Responsável" saem sem dois-pontos num texto só; em terminal estreito ou com nomes longos, os quatro pares (autor, responsável, criada, atualizada) empilham com os rótulos em coluna e o nome longo é cortado com reticências. A posição da rolagem (`1-9/10 ↓`) passa a contar na altura da área rolável. Na tela de atalhos, as teclas ficam numa coluna e a descrição longa recua na continuação.
