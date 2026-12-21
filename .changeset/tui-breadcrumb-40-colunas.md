---
'redmine-context': patch
---

TUI em terminal estreito (#402). O breadcrumb fica sempre numa linha e não repete o grupo do onboarding (`Início › Onboarding › URL › Modo`). Quando o caminho não cabe, as telas mais antigas viram um único `…` (`… › Minhas issues › Detalhe da issue`), e o pai e a tela atual só encolhem por último, no limite de palavra. O detalhe da issue cabe num terminal de 40×24, mesmo com um assunto que quebra linha; um assunto muito longo para em 3 linhas com reticência (inteiro no export). Na busca, o campo mantém o espaço depois de `Buscar:` e não quebra mais a linha; com um status longo, o campo fica com no mínimo 16 colunas e o filtro ao lado é cortado (`[Aguardando…]`) ou sai da linha, e a mensagem de login cancelado quebra sem começar a linha com espaço.
