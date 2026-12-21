---
'redmine-context': patch
---

TUI em terminal estreito (#402). O breadcrumb fica sempre numa linha e não repete o grupo do onboarding (`Início › Onboarding › URL › Modo`). Quando o caminho não cabe, as telas mais antigas viram um único `…` (`… › Minhas issues › Detalhe da issue`), e o pai e a tela atual só encolhem por último, no limite de palavra. O detalhe da issue cabe num terminal de 40×24, mesmo com um assunto que quebra linha. Na busca, o campo mantém o espaço depois de `Buscar:` e não quebra mais a linha, e a mensagem de login cancelado quebra sem começar a linha com espaço.
