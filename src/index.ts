import { createRequire } from 'node:module';

export const TOOL_NAME = 'redmine-context';

// A versão é LIDA do package.json, nunca copiada à mão: o bump do changesets
// altera só o manifesto, e uma constante literal aqui ficava para trás a cada
// release (foi o que aconteceu no 1.0.0, com o gate de empacotamento reprovando).
// `../package.json` resolve tanto de `src/` (dev/testes) quanto de `dist/` (pacote
// publicado — o npm sempre inclui o manifesto no tarball).
const requireJson = createRequire(import.meta.url);
const pkg = requireJson('../package.json') as { version: string };

/** Versão da ferramenta, sempre igual à `version` do package.json. */
export const TOOL_VERSION = pkg.version;

// Superfície pública do core: contrato de tipos + padrão de progresso (ADR-005).
// As superfícies devem consumir o core somente por aqui / por ./contract.js.
export * from './contract.js';

// Orquestração get → normalize → bundle reutilizável por CLI (#17) e MCP (#18).
export {
  fetchIssueBundle,
  type BundleFormat,
  type FetchIssueBundleOptions,
  type IssueBundleResult,
} from './fetch-issue-bundle.js';

// Orquestração de extração de anexos (M3-10): baixa → dispatcher → extrator →
// cache → Map<attachmentId, ExtractionResult>, embutida nos bundles pela flag
// `extractAttachments` de `fetchIssueBundle`. CLI/MCP ligam a flag na #55.
export {
  extractIssueAttachments,
  type ExtractIssueAttachmentsOptions,
} from './extract-issue-attachments.js';

// Orquestração get → normalize → extração de UM anexo (M3-13): reutiliza o
// pipeline com cache de `extractIssueAttachments` para a tool MCP read-only
// `get_attachment_text` (#55). Devolve o ExtractionResult do anexo pedido.
export {
  fetchAttachmentText,
  fetchAttachmentTextCacheFirst,
  AttachmentNotFoundError,
  type FetchAttachmentTextOptions,
  type FetchAttachmentTextCacheFirstOptions,
  type AttachmentTextResult,
} from './fetch-attachment-text.js';

// Leitura cache-first não-bloqueante das extrações (M4-11 #70): lê o que está
// pronto e sinaliza `processing` para o resto, disparando a extração cara em
// background pela fila — a superfície MCP responde na hora (< 5s), sem bloquear.
export {
  extractIssueAttachmentsCacheFirst,
  makeQueueBackgroundExtractor,
  processingResult,
  type BackgroundExtractionTarget,
  type BackgroundExtractor,
  type BackgroundCompute,
  type CacheFirstExtractionOptions,
  type QueueBackgroundOptions,
} from './cache-first.js';

// Orquestração de busca (filtros + full-text best-effort) para a tool MCP (#19).
export {
  fetchIssueSearch,
  SEARCH_DEFAULT_LIMIT,
  type FetchIssueSearchOptions,
  type IssueSearchFilters,
  type IssueSearchResult,
} from './fetch-issue-search.js';

// Item estruturado da busca — a TUI renderiza a partir daqui em vez do Markdown
// do bundle, que carrega as fences `<untrusted-content>` destinadas ao LLM.
export type { SearchListItem } from './bundle/index.js';

// Primitiva full-text `/search.json` (usada pela orquestração acima).
export { searchIssues, type SearchIssuesOptions, type SearchIssuesPage } from './client/index.js';

// Orquestração "últimas issues" (tool MCP `get_last` e comando CLI `last`):
// ordena por updated/created/priority e devolve o BUNDLE COMPLETO das mais
// recentes — atalho de um passo, sem exigir o id antes.
export {
  fetchLastIssues,
  LAST_DEFAULT_ORDER,
  LAST_DEFAULT_COUNT,
  LAST_MAX_COUNT,
  type LastIssuesOrder,
  type FetchLastIssuesOptions,
  type LastIssuesResult,
} from './fetch-last-issues.js';

// Client HTTP base (auth por api_key + retry) — usado por telas que precisam
// montar suas próprias chamadas ao core sem uma orquestração pronta (ex.: a
// home da TUI, #29, que lista "minhas issues" via `listIssues` abaixo).
export {
  createHttpClient,
  type HttpClient,
  type HttpClientOptions,
  type QueryParams,
} from './client/index.js';

// Listagem paginada de issues (`GET /issues.json`), payload bruto sem
// normalização — usada pela home da TUI (#29) com o filtro `assigned_to_id=me`.
export { listIssues, type ListIssuesOptions, type RedmineIssuePayload } from './client/index.js';

// Detalhe completo de uma issue (`GET /issues/{id}.json`), payload bruto sem
// normalização — usado pela tela de detalhe da TUI (#31), que normaliza com
// `normalizeIssue` abaixo para render o modelo estável `Issue` (sem passar
// pelo bundle Markdown/JSON, que é o formato de saída da CLI/MCP, não do
// modelo em memória que a TUI precisa para paginar/rolar o conteúdo).
export { getIssue } from './client/index.js';

// Normalização do payload bruto de issue no modelo estável `Issue` do
// contrato — usada por `fetchIssueBundle` (CLI/MCP) e, desde a #31, também
// diretamente pela tela de detalhe da TUI (`getIssue` + `normalizeIssue`,
// sem serializar para Markdown/JSON).
export { normalizeIssue } from './normalize/index.js';

// Empacotamento Markdown/JSON direto (M1-09/M1-10) — usado por
// `fetchIssueBundle` internamente e, desde a #33, também diretamente pela
// tela de exportação da TUI: a issue já está normalizada em memória (`./use-issue-detail.js`,
// #31), então gravar o bundle não precisa refazer a busca+normalização via
// `fetchIssueBundle` — só empacotar o que já foi carregado.
export {
  buildMarkdownBundle,
  buildJsonBundle,
  EXTRACTED_TEXT_MAX, // teto do texto extraído: a seção de anexos do MD e a get_attachment_text (#369, #421)
  fenceBlock,
  fitBlock, // corta o texto antes do fenceBlock, no teto da get_attachment_text (#421)
  isBlank, // vazio é só espaço e quebra, NEL e FS/GS/RS inclusive (#421)
  oneLine, // valor externo fora de bloco: uma linha, sem tag e sem HTML ativo (#381)
  type MarkdownBundleMeta,
  type QuoteFit,
  type JsonBundle,
  type JsonBundleEnvelope,
  type JsonBundleMeta,
  type JsonBundleSource,
} from './bundle/index.js';

// Texto externo seguro para o terminal: TUI, stderr e stdout TTY da CLI e log do MCP (#368, #389).
export { terminalLine, terminalLines, terminalMessage, terminalBundle } from './terminal-line.js';

// Semântica dos journal details (rótulos legíveis + ids resolvidos) — UMA fonte
// de verdade para o bundle Markdown e para a tela de detalhe da TUI, que antes
// mostrava os ids crus (`status_id: 12 → 7`). Cada superfície aplica sua própria
// política de confiança sobre as partes devolvidas.
export {
  collectUsers,
  journalDetailLabel,
  journalDetailValue,
  type DetailLookups,
  type DetailPart,
} from './bundle/journal-detail.js';

// Enumerações da instância (`id → nome`) — resolvem os ids HISTÓRICOS que o
// estado atual da issue não cobre. Memoizado por instância; degrada em silêncio.
export {
  fetchEnumerations,
  clearEnumerationsCache,
  type RedmineEnumerations,
} from './client/index.js';

// Erros HTTP tipados — usados pelas superfícies para mapear exit codes (ADR-005).
export {
  RedmineHttpError,
  RedmineAuthError,
  RedmineForbiddenError,
  RedmineNotFoundError,
} from './client/index.js';

// Login por senha (M1-07) e cascata de credenciais (M1-08) para as superfícies.
export {
  loginWithPassword,
  validateApiKey,
  RedmineLoginError,
  type LoginOptions,
  type LoginResult,
  type ValidateApiKeyOptions,
} from './config/index.js';
export {
  createCredentialCascade,
  resolveApiKey,
  describeCredentialSource,
  normalizeInstanceUrl,
  CredentialStoreError,
  type CredentialCascadeOptions,
  type CredentialSourceKind,
} from './config/index.js';

// Persistência da URL da instância (#187) — fallback além de REDMINE_URL/--url.
export {
  defaultSettingsStore,
  resolveInstanceUrl,
  type InstanceUrlOrigin,
  type ResolvedInstanceUrl,
  type SettingsStore,
} from './config/index.js';

// Diagnóstico de binários de mídia (M3-11 #53, M4-01 #57) — núcleo do comando
// `doctor` (CLI) e da seção "Binários de mídia" da TUI. Detecção de tesseract,
// ffmpeg e whisper.cpp + status do modelo GGUF, com hint de instalação por SO
// (ADR-002).
export {
  diagnoseBinaries,
  tesseractInstallHint,
  pdftotextInstallHint,
  ffmpegInstallHint,
  whisperInstallHint,  type BinaryDiagnosis,
  type DiagnoseBinariesOptions,
} from './config/index.js';

// Localização de binários de mídia e path canônico do modelo GGUF (M4-01, #57).
// `whisperModelDir` é o ponto único de verdade do cache de modelos, consumido
// pelo `doctor` e pelo download do modelo (#58) (ADR-002).
export {
  findFfmpeg,
  detectFfmpegVersion,
  findWhisper,
  whisperModelDir,
  type FfmpegLocation,
  type WhisperLocation,
} from './extract/index.js';

// Download do modelo GGUF com SHA-256 pinado e guard headless (M4-02, #58).
// Opt-in interativo (ADR-002): recusa em MCP/headless; consome `whisperModelDir`.
export {
  downloadGgufModel,
  GgufDownloadError,
  GGUF_MODEL_NAME,
  GGUF_MODEL_URL,
  GGUF_MODEL_SHA256,
  type DownloadGgufOptions,
  type GgufDownloadFailure,
} from './extract/index.js';
