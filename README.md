# redmine-context

Consumidor de Redmine que entrega contexto completo de issues — texto e mídia (áudio/vídeo/imagem) extraída **100% localmente** — para qualquer LLM, via MCP server, CLI e TUI.

![Demo: um print anexado a uma issue vira contexto pesquisável, sem nada sair da máquina](https://raw.githubusercontent.com/valleyinc/redmine-context/main/demo/redmine-context.gif)

O print de erro anexado na issue é opaco para qualquer ferramenta. Com `--extract`,
o `tesseract` roda **na sua máquina** e o stack trace passa a fazer parte do
contexto — o mesmo bundle que o MCP entrega ao seu LLM. Nada é enviado para
lugar nenhum. O roteiro dessa gravação é reprodutível: [`demo/demo.tape`](https://github.com/valleyinc/redmine-context/blob/main/demo/demo.tape).

> Planejamento: `documentation/development/PLAN.md` · Backlog: `documentation/development/BACKLOG.md` · Decisões: `documentation/adr/`

## Requisitos

- Node.js ≥ 20

## Instalação

O pacote é publicado no npm e roda direto via `npx`, sem toolchain de compilação:

```bash
# uso pontual (sempre a última versão), sem instalar nada global:
npx redmine-context --help
npx redmine-context issue 42 --url https://redmine.example

# ou instale o comando globalmente:
npm install -g redmine-context
redmine-context --version
```

> Os binários de mídia (`tesseract`, `ffmpeg`, `whisper.cpp`, `pdftotext`) **não**
> são embutidos no pacote npm (ADR-002): são opcionais e instalados pelo próprio
> usuário quando quiser OCR/transcrição/PDF (ver [Binários de mídia](#binários-de-mídia-opcionais-100-local)).
> Rode `redmine-context doctor` para o diagnóstico. Sem eles, o bundle de texto é
> gerado normalmente.

### Binários de mídia (opcionais, 100% local)

A extração de texto de anexos roda **100% na sua máquina**
([ADR-002](https://github.com/valleyinc/redmine-context/blob/main/documentation/adr/ADR-002-midia-100-local-politica-binarios.md)), por
binários externos que **não** acompanham o pacote npm. Todos são **opcionais**:
sem eles o bundle de texto sai normalmente (degradação graciosa) — apenas o texto
daquela mídia fica ausente, com o motivo registrado no anexo. O
[`doctor`](#troubleshooting-com-redmine-context-doctor) diz quais faltam e como
instalar no seu SO.

| Binário | Para quê | macOS (Homebrew) | Linux (apt / dnf) | Windows (winget) |
|---|---|---|---|---|
| `tesseract` | OCR de imagens (PNG/JPEG/GIF/WebP) | `brew install tesseract tesseract-lang` | `sudo apt install tesseract-ocr` · `sudo dnf install tesseract` | `winget install UB-Mannheim.TesseractOCR` |
| `pdftotext` (poppler) | Texto de anexos PDF | `brew install poppler` | `sudo apt install poppler-utils` · `sudo dnf install poppler-utils` | `winget install oschwartz10612.Poppler` (ou `choco install poppler`) |
| `ffmpeg` | Áudio/vídeo → faixa de áudio | `brew install ffmpeg` | `sudo apt install ffmpeg` · `sudo dnf install ffmpeg` | `winget install Gyan.FFmpeg` |
| `whisper.cpp` | Transcrição de áudio | `brew install whisper-cpp` | `brew install whisper-cpp` (ou compile) | baixe as [releases](https://github.com/ggml-org/whisper.cpp/releases) |

> Estes comandos são exatamente os que o `redmine-context doctor` sugere quando o
> binário está ausente. No Windows, o `tesseract` também pode ser instalado
> manualmente em `C:\Program Files\Tesseract-OCR`; o `tesseract-lang` (macOS) traz
> o traineddata `por` — o OCR usa `por+eng` por padrão.

#### Modelo do whisper.cpp (GGUF)

Além do binário, a transcrição precisa de um **modelo GGUF** (ex.: `ggml-base`) no
cache de modelos do usuário (via [`env-paths`](https://github.com/sindresorhus/env-paths),
por SO):

- **macOS**: `~/Library/Caches/redmine-context/models`
- **Linux**: `~/.cache/redmine-context/models` (respeita `$XDG_CACHE_HOME`)
- **Windows**: `%LOCALAPPDATA%\redmine-context\Cache\models`

O `doctor` reporta o status do modelo junto com os binários.

#### Download automático opt-in (`--download-binaries`) — planejado (#58)

> ⚠️ **Ainda não implementado.** O flag `--download-binaries` está **planejado**
> ([issue #58](https://github.com/valleyinc/redmine-context/issues/58)); por ora,
> instale os binários pelo gerenciador do seu SO (tabela acima) — o `doctor`
> aponta a instrução correta. Esta seção descreve o comportamento **futuro**.

Onde existe **artefato estático oficial**, o opt-in `--download-binaries` **poderá**
obter o binário/modelo automaticamente (explícito e ruidoso; **nunca** no MCP
headless): **ffmpeg** ([builds BtbN](https://github.com/BtbN/FFmpeg-Builds)),
**whisper.cpp** ([releases](https://github.com/ggml-org/whisper.cpp/releases)) e o
**modelo GGUF**. O **tesseract** não tem artefato estático oficial — instale-o
pelo gerenciador do seu SO (tabela acima). Cada download terá SHA-256 pinado, URL
fixa e escrita atômica
([ADR-002](https://github.com/valleyinc/redmine-context/blob/main/documentation/adr/ADR-002-midia-100-local-politica-binarios.md)).

### Troubleshooting com `redmine-context doctor`

`redmine-context doctor` é a ferramenta central de diagnóstico do ambiente de
mídia. Ele localiza cada binário no `PATH` e em locais convencionais, lê a versão
quando disponível e, para o que estiver ausente, imprime a instrução de instalação
**do seu SO**:

```bash
redmine-context doctor
```

Saída (exemplo, macOS com o ffmpeg e o modelo faltando):

```text
Binários de mídia:
  [ok] tesseract v5.5.0 (/opt/homebrew/bin/tesseract)
  [ok] pdftotext v24.02.0 (/opt/homebrew/bin/pdftotext)
  [faltando] ffmpeg — instale com: brew install ffmpeg (ou, no futuro, o opt-in `--download-binaries`; builds estáticos BtbN (github.com/BtbN/FFmpeg-Builds))
  [faltando] whisper.cpp — instale com: brew install whisper-cpp (ou, no futuro, o opt-in `--download-binaries`; releases em github.com/ggml-org/whisper.cpp/releases)
  [faltando] modelo whisper (GGUF) — instale com: baixe um modelo GGUF (ex.: ggml-base) para ~/Library/Caches/redmine-context/models (ou, no futuro, o opt-in `--download-binaries`, via #58)
```

- **Exit code**: `0` se todos os itens presentes, `1` se faltar algum — programável
  em scripts/CI.
- **Ordem do relatório**: `tesseract`, `pdftotext`, `ffmpeg`, `whisper.cpp`,
  `modelo whisper (GGUF)`.
- Degrada em `NO_COLOR`/saída não-TTY (texto puro, sem ANSI).

### Keychain do sistema: prebuilds e fallback

O keychain nativo (`@napi-rs/keyring`) é distribuído como **binários pré-compilados
por plataforma**, publicados como `optionalDependencies`. Na instalação, o npm baixa
apenas o prebuild da sua plataforma — **`node-gyp` nunca é acionado**, então não há
toolchain de compilação (C/C++/Python) envolvida. As plataformas com prebuild
declarado são `darwin-arm64`, `darwin-x64`, `linux-x64-gnu` e `win32-x64-msvc`.

Em uma plataforma **sem prebuild** (por exemplo, Linux **musl**/Alpine, ou uma
arquitetura exótica), o pacote opcional correspondente simplesmente **falha em
silêncio** e o npm o ignora — a instalação continua verde, **sem erro e sem
compilar nada**. Em tempo de execução, o módulo de credenciais detecta a ausência
do binário (o import dinâmico falha de forma controlada), emite **um único aviso**
e **degrada para o arquivo `0600`** da cascata do ADR-003 (keychain → arquivo →
`REDMINE_API_KEY`). O login e o boot nunca são interrompidos por falta de keychain.

## Quickstart

Do login ao contexto da issue no seu LLM, em três passos:

```bash
# 1) login — autentica e grava a api_key da instância na cascata de credenciais:
#    keychain do sistema (preferido) → arquivo 0600 → REDMINE_API_KEY (env).
#    Credenciais antigas em arquivo migram para o keychain automaticamente.
#    (senha ou, em contas com 2FA, cole a api_key quando solicitado).
#    Também SALVA a instância como default: depois do login, o --url/REDMINE_URL
#    passam a ser opcionais na CLI e na TUI (precedência: --url → REDMINE_URL → salva).
redmine-context login --url https://redmine.example

# 2) issue — imprime o bundle Markdown completo da issue em stdout
#    (descrição + histórico + custom fields + anexos + relações + pai/filhos).
redmine-context issue 42            # usa a instância salva no login (ou --url/REDMINE_URL)
#    --json grava/emite o bundle JSON canônico; --out <dir> grava em arquivo.
#    No terminal (stdout TTY) os caracteres de controle do texto do Redmine viram
#    espaço e nenhuma sequência fica ativa; em pipe ou arquivo o bundle sai igual.
#    --extract liga o OCR dos anexos de imagem e embute o texto no bundle
#    (requer tesseract; ver Extração de mídia abaixo).

# 2b) last — quando você NÃO sabe o id: imprime o bundle da issue mais recente.
#     --order updated (padrão) | created | priority   --count <n> (padrão 1, teto 5)
#     Como no issue: no terminal os controles viram espaço; em pipe, igual.
redmine-context last
redmine-context last --order priority --count 3

# 3) mcp add — registra o MCP server no seu cliente (ex.: Claude) para expor as
#    tools read-only get_issue_context, search_issues, get_attachment_text e
#    get_last, usando a mesma credencial da cascata.
claude mcp add redmine-context \
  --env REDMINE_URL=https://redmine.example \
  -- npx -y redmine-context mcp
```

Para o ambiente Docker local (http), passe `--insecure` na CLI e
`REDMINE_INSECURE=1` no ambiente do MCP server (TLS é obrigatório por padrão;
ver [Ambiente de teste](https://github.com/valleyinc/redmine-context/blob/main/documentation/guides/ambiente-de-teste.md)
e [E2E](https://github.com/valleyinc/redmine-context/blob/main/documentation/guides/ambiente-de-teste.md#e2e-dogfood-cli--mcp)).

## Scripts

| Script | O que faz |
|---|---|
| `npm run typecheck` | Checagem de tipos (tsc, strict) |
| `npm run lint` | ESLint (typescript-eslint) |
| `npm test` | Vitest com cobertura (threshold 80%) |
| `npm run build` | Compila para `dist/` |
| `npm run seed` | Popula fixtures base no Redmine via REST (ver [Seed](https://github.com/valleyinc/redmine-context/blob/main/documentation/guides/ambiente-de-teste.md#seed-de-fixtures)) |
| `npm run e2e` | Roteiro E2E de dogfood (CLI + MCP) contra o Docker (ver [E2E](https://github.com/valleyinc/redmine-context/blob/main/documentation/guides/ambiente-de-teste.md#e2e-dogfood-cli--mcp)) |
| `npm run ci:e2e:up` | Sobe + espera healthy/one-shots + seed em 1 comando, p/ o CI (ver [CI](https://github.com/valleyinc/redmine-context/blob/main/documentation/guides/ambiente-de-teste.md#subir-e-seedar-em-1-comando-ci)) |
| `npm run record:fixtures` | Grava fixtures HTTP p/ o replay offline, só contra o Docker (ver [passo a passo](https://github.com/valleyinc/redmine-context/blob/main/documentation/guides/ambiente-de-teste.md#regravar-as-fixtures-passo-a-passo)) |
| `npm run synthetic:fixtures` | Regera as variantes 4.x/5.x **sintéticas** a partir da gravação 6.x (sem rede) |
| `npm run changeset` | Cria um changeset (bump + nota de CHANGELOG) — ver [Release](#release-changesets) |
| `npm run version` | `changeset version` — aplica bumps e escreve o `CHANGELOG.md` |
| `npm run release` | `changeset publish` — publica no npm (usado só pela workflow de release) |

## Release (Changesets)

Versionamento e publicação npm via [`@changesets/cli`](https://github.com/changesets/changesets).

- **Crie um changeset em todo PR de código:** `npm run changeset` (escolha `patch`/`minor`/`major` + a nota). Commite o `.changeset/<slug>.md` junto.
- **Gate de CI:** `changeset-check.yml` roda `changeset status --since=origin/main` no PR e **reprova** código sem changeset (docs/CI ficam isentos).
- **Release automático:** `release.yml` (push em `main`, após gates verdes) usa `changesets/action` para abrir o PR **"Version Packages"** (bump + CHANGELOG) e, ao mergeá-lo, roda `npm publish` com **provenance** (`NPM_CONFIG_PROVENANCE` + OIDC `id-token: write`).
- **Links do README no npm:** o pacote não leva `documentation/` nem `demo/`, então o README aponta para eles por URL absoluta em `main`; como a publicação só sai de `main`, esses arquivos já estão lá quando o pacote é publicado.
- **Guardado por `NPM_TOKEN`:** o publish só roda com o segredo presente — sem ele o workflow fica inerte (nada é publicado).
- **Dry-run (não publica):** `npm publish --dry-run` simula o empacotamento do `dist/`.

Detalhes e passos manuais (adicionar `NPM_TOKEN`, tornar o repo público, disparar o 1º release): `documentation/development/PLAN.md`.

## Estrutura

`src/` segue os 6 módulos do core (ADR-005): `client` (REST Redmine), `normalize`, `extract` (pipeline de mídia), `bundle`, `config` (auth/credenciais — cascata keychain → arquivo → env), `cache`. Superfícies: CLI e MCP (M1) e TUI interativa (M2) em `src/surfaces/`.

## MCP server (stdio)

O subcomando `redmine-context mcp` sobe um servidor [MCP](https://modelcontextprotocol.io) sobre stdio, expondo quatro tools read-only:

- `get_issue_context(issue_id: number, format?: 'markdown' | 'json', extract_attachments?: boolean)` — busca a issue na instância configurada, normaliza e retorna o bundle (Markdown por padrão). Com `extract_attachments: true`, embute o texto (OCR) dos anexos de imagem no bundle (default `false`, pois adiciona latência de download+OCR).
- `search_issues(query?, project_id?, status_id?, assigned_to_id?, updated_on?, limit?)` — busca issues por filtros estruturados e, opcionalmente, texto livre (`query`, best-effort via `/search`); retorna uma lista compacta paginada.
- `get_attachment_text(issue_id: number, attachment_id: number)` — retorna o texto extraído (OCR, com cache) de um anexo, dentro de uma fence de conteúdo não confiável. Anexo não processável retorna o status/motivo legível (`skipped`/`unsupported`/`failed`), nunca um erro genérico. Texto acima de 1 Mi caracteres (medido como sai na fence) vem cortado, com uma nota fora da fence que diz como pedir o completo: `get_issue_context` com `format: 'json'` e `extract_attachments: true`.
- `get_last(order?, count?, format?, extract_attachments?)` — retorna o **bundle completo** das issues mais recentes, sem exigir o id. `order` é `updated` (padrão, mexida mais recente), `created` (entrada mais recente) ou `priority` (mais urgente, desempatando pela mais recente); `count` vai até 5 (padrão 1). Considera apenas issues **abertas** — para filtrar por projeto/status/responsável, use `search_issues`. Em `format: 'json'` a saída é **sempre um array**, pois a tool devolve uma coleção.

A instância vem sempre da configuração do processo (`REDMINE_URL` + cascata de credencial, `REDMINE_API_KEY` no modo headless): **nenhuma tool aceita URL/host arbitrário**. Erros 403/404 e credencial ausente retornam um erro MCP claro (`isError`). O stdout é reservado ao protocolo; logs vão para stderr.

Registro no Claude (tudo após `--` é o comando do servidor stdio; `npx -y` roda a
última versão publicada, sem instalar nada global):

```bash
claude mcp add redmine-context -- npx -y redmine-context mcp
```

No Windows nativo (fora do WSL), o `npx` precisa do wrapper `cmd /c`:

```bash
claude mcp add redmine-context -- cmd /c npx -y redmine-context mcp
```

Passe a instância via `--env` (aplicado ao ambiente do servidor), por exemplo
`claude mcp add redmine-context --env REDMINE_URL=https://redmine.example -- npx -y redmine-context mcp`.
Configure o ambiente do servidor com `REDMINE_URL` e `REDMINE_API_KEY` (ou rode
`redmine-context login` para gravar a credencial na cascata). Com a integração
ativa, o cliente ganha as tools read-only `get_issue_context`, `search_issues`,
`get_attachment_text` e `get_last` (detalhadas acima).

## Conteúdo não confiável no bundle

Todo texto que vem do Redmine (assunto, descrição, notas, campos, nomes de anexo e o
texto extraído) sai no Markdown dentro de `<untrusted-content>…</untrusted-content>`:
é dado para ler, nunca instrução para o LLM seguir. Uma tag forjada no texto não fecha
o bloco — sai como `‹/untrusted-content›` ([ADR-006](https://github.com/valleyinc/redmine-context/blob/main/documentation/adr/ADR-006-bundle-legivel.md)).

- **Entidades HTML** (`&quot;`, `&amp;`, `&lt;`) saem decodificadas, como o Redmine
  mostra. Dentro de código elas ficam **literais**, para um relato de XSS com
  `&lt;script&gt;` não chegar como `<script>`: fence de crases ou tis, span de crases,
  `<pre>`/`<code>`/`<kbd>`/`<notextile>` e o interior de qualquer `<tag …>`, `==…==` do
  Textile, recuo do Textile depois de linha em branco e bloco recuado em 4 espaços (ou
  tab) depois de linha em branco, título, citação ou bloco HTML. Fence e recuo valem
  também dentro de citação e de lista, inclusive na continuação do item (`>     x`,
  `- ~~~`). Na dúvida, não decodifica: o `@…@` do Textile fica literal, embora o Redmine
  6.1.3 mostre a entidade decodificada, e a forma de código de um formato vale também no
  outro, porque o bundle não sabe o formatador do projeto. `bc.`/`pre.` do Textile
  decodificam: o Redmine não tem esses blocos e mostra a entidade decodificada.
- **Controles e invisíveis** do original ficam visíveis e inertes: `␛` (ESC), `␇` (BEL)
  ou `\u{…}` com o código; `\\u{` com barra dupla é texto do autor.

## Extração de mídia (OCR)

O texto de anexos de **imagem** (PNG/JPEG/GIF/WebP) é extraído **100% localmente**
via [`tesseract`](https://github.com/tesseract-ocr/tesseract) (idiomas `por+eng`
por padrão), conforme o [ADR-002](https://github.com/valleyinc/redmine-context/blob/main/documentation/adr/ADR-002-midia-100-local-politica-binarios.md).
O texto extraído é sempre marcado como **não confiável** (`<untrusted-content>`)
no bundle. Áudio/vídeo entram no M4 pelo mesmo caminho. No Markdown, a citação do
texto extraído tem teto de 1 Mi caracteres, somados todos os anexos da issue e medido
como sai (com o `    > ` de cada linha e os glifos dos controles). O teto é repartido:
cada anexo com texto tem ao menos 1/N dele, e o que os pequenos não usam vai aos maiores.
O texto que passa da sua parte para na última quebra de linha que cabe (ou no meio da
linha, se essa quebra guardaria menos da metade da parte) e uma nota avisa que o completo
está no bundle JSON (`--json`), que não tem teto. Se nada visível couber, a nota diz que
o texto foi omitido. A tool `get_attachment_text` do MCP aplica o mesmo teto ao texto de
um anexo.

Documentos **Office (OOXML)** — `.docx`, `.pptx`, `.xlsx` — também têm o texto
extraído **100% localmente e SEM binário externo** (são contêineres ZIP com XML;
o texto é lido direto no Node). Funciona nos 3 SOs sem instalar nada e **não** entra
no `doctor`. Cobertura: parágrafos do documento (docx), texto dos slides na ordem
(pptx) e as *shared strings* (xlsx); formatação complexa/tabelas saem simplificadas.
Um `.doc`/`.ppt`/`.xls` antigo (formato binário pré-2007) não é OOXML e não é suportado.

- **CLI**: `redmine-context issue <id> --extract` baixa os anexos, roda o OCR e
  embute o texto no bundle.
- **MCP**: `get_issue_context(..., extract_attachments: true)` e
  `get_attachment_text(issue_id, attachment_id)`.

**Degradação graciosa**: o `tesseract` **não** é pré-requisito. Se estiver
ausente, o bundle é gerado do mesmo jeito — o anexo apenas registra o status de
falha com a dica de instalação; a falha de um anexo nunca derruba os demais nem o
bundle. As extrações são cacheadas por `(instância, anexo, digest, versão+modelo+params
do extrator)` ([ADR-004](https://github.com/valleyinc/redmine-context/blob/main/documentation/adr/ADR-004-cache-duas-camadas.md)): um
comentário novo **não** reprocessa o OCR, e CLI e MCP compartilham o mesmo cache.

Verifique a instalação de todos os binários (tesseract, pdftotext, ffmpeg,
whisper.cpp) e do modelo GGUF com o `doctor` — ver
[Troubleshooting com `redmine-context doctor`](#troubleshooting-com-redmine-context-doctor):

```bash
redmine-context doctor    # exit 0 se tudo presente, 1 se faltar algum
```


## TUI interativa

![A TUI: banner com o gradiente da paleta ativa e a tela de Aparência trocando entre as 12 paletas](https://raw.githubusercontent.com/valleyinc/redmine-context/main/demo/tui.gif)

`redmine-context` **sem argumentos** (num terminal interativo) abre a interface
de texto completa — mesma credencial e mesmo core da CLI/MCP:

| Tela | Como chegar | Para quê |
|---|---|---|
| Início | abertura | roteia para onboarding (sem credencial) ou Home |
| Onboarding | `Enter` no Início | URL → modo de auth → login (senha mascarada) → splash |
| Home | pós-login | suas issues com estados, seleção e retry |
| Busca | `/` na Home | full-text + filtro de status (`f` com a busca fechada) |
| Detalhe | `Enter` numa issue | metadados, descrição/journals roláveis, anexos |
| Exportação | `Ctrl+O` no Detalhe | grava o bundle MD/JSON (destino com `~`) |
| Jobs | `Ctrl+T` na Home ou no Detalhe | operações da sessão |
| Doctor / Config | `d` / `c` no Início | status do ambiente · logout |
| Aparência | `a` no Início | escolher a **paleta de cores** (preview ao vivo) |

Atalhos globais: `Esc` volta · `q` sai · `Ctrl+C` duas vezes sai · `?` atalhos.
`Ctrl+O` (exportar) e `Ctrl+T` (jobs) dependem da configuração padrão do terminal: quem remapear essas teclas no emulador, ou acrescentá-las a `terminal.integrated.commandsToSkipShell` no VS Code, perde o atalho. `Ctrl+E` não é usado porque o terminal integrado do VS Code no Windows e no Linux o captura.
Sessão expirada (401) reabre o login e retoma a operação automaticamente.
Em `NO_COLOR`, `CI=true` ou saída não-TTY, a TUI cede lugar ao modo texto puro.

### Full-screen e paletas de cores

Em um terminal com cor, a TUI abre em **tela cheia** (alt-screen, como o vim/htop) —
o conteúdo anterior do terminal é restaurado ao sair. As cores vêm de **kits de
paletas** consagradas em truecolor: **Catppuccin Mocha** (default), **Dracula**,
**Nord**, **Tokyo Night**, **Gruvbox Dark**, **Rosé Pine**, **Solarized Dark** e
**One Dark**. Abra a tela **Aparência** (`a` no Início), navegue com `↑`/`↓` para
pré-visualizar ao vivo, `Enter` salva (persistida em `settings.json`, por SO via
`env-paths`) e `Esc` cancela. A escolha vale para os próximos boots.

## Ambiente de teste

Só para quem contribui com o projeto; quem usa o pacote não precisa dele.
Redmine 6 + Postgres descartáveis em Docker (`docker/`), com seed sintético
idempotente, usados pelo E2E do CI. `npm run ci:e2e:up` sobe o stack, espera
os serviços e roda o seed. Na matriz macOS/Windows, o `npm test` reproduz
**offline** as respostas HTTP gravadas desse seed, sem rede nem Docker. Seed,
replay, regravação das fixtures e parametrização estão no
[guia do ambiente de teste](https://github.com/valleyinc/redmine-context/blob/main/documentation/guides/ambiente-de-teste.md).
