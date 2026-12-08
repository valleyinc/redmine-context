---
'redmine-context': patch
---

TUI sem "Pressione" e sem sobreposição no detalhe (#399, resíduos da #392):

- Rodapés e dicas no padrão `tecla verbo, …`, quebrando só entre pares, nunca entre a tecla e o verbo (boas-vindas, configuração, doctor, atalhos, onboarding e erros da home).
- Busca aberta: rodapé `Esc fecha a busca, ↑/↓ navega, Enter abre.` e, com a busca vazia, a dica `Digite para buscar. f filtra com a busca fechada.`
- "Login cancelado." com `r tenta de novo` no rodapé; na busca, "Login cancelado. Digite de novo para tentar."
- Detalhe: "Autor" e "Responsável" sem dois-pontos num texto só; em terminal estreito ou com nomes longos, autor, responsável e datas empilham com os rótulos em coluna e o nome longo é cortado com reticências.
- Detalhe: a altura da área rolável desconta o rodapé quebrado em terminal estreito, e o frame não passa da tela.
- A posição da rolagem (`1-9/10 ↓`) conta na altura da área rolável; PgDn/PgUp avançam a altura menos 1 linha.
- Tela de atalhos: textos encurtados, teclas numa coluna e a continuação da descrição alinhada a ela em qualquer largura.
