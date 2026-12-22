---
'redmine-context': patch
---

TUI em terminal estreito (#402). O breadcrumb fica sempre numa linha e não repete o grupo do onboarding (`Início › Onboarding › URL › Modo`). Quando o caminho não cabe, as telas mais antigas viram um único `…` (`… › Minhas issues › Detalhe da issue`), e o pai e a tela atual só encolhem por último, no limite de palavra. O detalhe da issue cabe num terminal de 40×24, mesmo com um assunto que quebra linha; um assunto muito longo para em 3 linhas com reticência (inteiro no export). Na busca, o campo mantém o espaço depois de `Buscar:` e não quebra mais a linha; com um status longo, o campo fica com no mínimo 16 colunas e o filtro ao lado é cortado (`[Aguardando…]`) ou sai da linha.

A lista da home e os resultados da busca ocupam uma linha por issue em qualquer largura: antes cada item passava 2 colunas da moldura e quebrava. O assunto fica com pelo menos metade da linha: um status longo é cortado antes, no limite de palavra e sem preposição pendurada (`[Aguardando validação…]`), e o responsável na busca encolhe por igual em toda a lista ou sai dela. No detalhe, o status longo é cortado para caber na linha da prioridade. Erros de rede, de permissão e de login cancelado quebram sem começar a linha com espaço, com a continuação alinhada ao texto depois do `✘`. A tela `?` lista o `Ctrl+C` e deixa o rodapé embaixo. As mensagens de espera usam `…` (com `...` no terminal legado).

Alt+letra não dispara mais os atalhos de letra solta. O terminal manda Alt+L igual a `l` com Meta, e na configuração isso fazia logout sem confirmação; Alt+Q fechava a TUI.
