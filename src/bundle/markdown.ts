/**
 * Bundle Markdown determinístico de uma issue normalizada (issue #16, ADR-005).
 *
 * Renderiza uma {@link Issue} num documento Markdown legível por humanos e por
 * LLMs, mantendo as MESMAS invariantes do bundle JSON (#15):
 *
 * 1. Determinismo: coleções recebem a ordenação estável DECLARADA — reutilizada
 *    de `./json.ts` ({@link compareJournals}, {@link byId}) sem duplicar a regra.
 *    Dois bundles do mesmo estado são byte-idênticos para o mesmo fuso; não há
 *    `generated_at` no corpo (o timestamp vive apenas no envelope do JSON, #15).
 * 2. Anti prompt-injection: TODO conteúdo textual derivado do Redmine (subject,
 *    descrição, notas de journal, valores de custom field, nomes e descrições de
 *    anexo, subjects de filhos) é isolado dentro de fences
 *    `<untrusted-content>...</untrusted-content>`. Este é EXATAMENTE o conjunto
 *    marcado `untrusted: true` no JSON, acrescido do nome do anexo (M1-10) e do
 *    tipo de relação (#272).
 *    Metadados estruturais (ids, datas, nomes de campos padrão) ficam fora; nas
 *    seções em bloco (relações, sub-issues, anexos) os montados por nós entram
 *    junto, na linha do item (#272).
 *    Datas saem no formato do idioma e no fuso de `meta.timeZone` (#274).
 * 3. Refs degradadas: o `NULL_REF` do normalize (`id === 0`) é renderizado como
 *    "(desconhecido)" — nunca como um nome vazio silencioso.
 *
 * No M1 os anexos são texto-only: referenciados pela URL de download do Redmine,
 * sem baixar o binário.
 */

import type {
  Attachment,
  CustomField,
  ExtractionResult,
  Issue,
  IssueChild,
  Journal,
  JournalDetail,
  RedmineRef,
} from '../contract.js';
import { dateFormats, formatDateTime, formatPureDate, type DateFormats } from '../i18n/dates.js';
import { t } from '../i18n/index.js';
import { decodeEntitiesOutsideCode, fenceSection, fitQuoted, flatten, neutralizeFence, oneLine, quoteLines, redmineLine, unifyBreaks, visibleControls, type BlockLine, type QuoteFit } from './fence.js';
import { journalDetailLabel, journalDetailValue, type DetailLookups } from './journal-detail.js';
import { byId, compareJournals, type ExtractionMap } from './json.js';

/** Metadados de empacotamento do bundle Markdown (sem timestamp — determinismo). */
export interface MarkdownBundleMeta {
  /** Base URL do Redmine de origem — compõe as URLs de download dos anexos. */
  baseUrl: string;
  /** Versão da ferramenta (`TOOL_VERSION`), registrada no rodapé de proveniência. */
  toolVersion: string;
  /**
   * Extrações de anexos (M3-10). Quando presente, cada anexo com resultado ganha
   * a seção "Texto extraído" — o texto de OCR dentro de `<untrusted-content>`.
   */
  extractions?: ExtractionMap;
  /**
   * Dicionários `id → nome` da instância (status/tracker/prioridade/usuários).
   * Sem eles, os ids HISTÓRICOS do journal saem como `#id` — legível, mas sem
   * significado ("não sei o que é status 12").
   */
  lookups?: DetailLookups;
  /** Fuso IANA das datas com hora (#274); ausente = o do sistema. Os testes o fixam. */
  timeZone?: string;
}

/** Atributos de journal cujo valor é data pura (`YYYY-MM-DD`). */
const PURE_DATE_ATTRS = new Set(['start_date', 'due_date']);

/** Placeholder de valor ausente numa alteração de journal. */
const ABSENT_VALUE = '∅';

/**
 * Teto da citação do texto extraído na seção de anexos do MD (#369), somados todos os anexos,
 * medido como ela sai: com o `    > ` de cada linha e os glifos do `visibleControls`. Sem teto,
 * 32 MiB de quebras viravam 192 MiB de MD e 32 MiB de U+33AF hostil passavam de 1,9 GB de pico na
 * dobra da fence, que roda uma vez sobre a seção inteira: um teto por anexo deixava N anexos
 * somarem N vezes isso. O JSON leva o texto inteiro. É também o teto da resposta da
 * `get_attachment_text` (#421), medido sem prefixo pelo `fitBlock`.
 */
export const EXTRACTED_TEXT_MAX = 1 << 20; // 1 Mi unidades UTF-16, ~250 mil tokens
/** Recuo da citação do texto extraído: item dentro do item do anexo. */
const EXTRACTED_INDENT = '    ';

/**
 * Reparte o {@link EXTRACTED_TEXT_MAX} entre os textos extraídos da seção (#369). Na 1ª passada,
 * cada um tem 1/N do teto, e o que coube fica como está. Na 2ª, o que sobrou vai aos cortados,
 * cada um com o saldo dividido pelos que faltam. Ninguém fica com menos de 1/N, e a ordem dos ids
 * não decide quem perde. Lê no máximo cerca de 2 vezes o teto, somados os anexos.
 *
 * @param texts - Texto extraído não vazio por id do anexo, na ordem da seção.
 * @returns O corte de cada texto.
 */
function fitExtractedTexts(texts: ReadonlyMap<number, string>): Map<number, QuoteFit> {
  const fits = new Map<number, QuoteFit>();
  const share = Math.floor(EXTRACTED_TEXT_MAX / Math.max(1, texts.size));
  let remaining = EXTRACTED_TEXT_MAX;
  const cut: [number, string][] = [];
  for (const [id, text] of texts) {
    const fit = fitQuoted(text, EXTRACTED_INDENT, share);
    if (fit.truncated) {
      cut.push([id, text]);
    } else {
      fits.set(id, fit);
      remaining -= fit.size;
    }
  }
  let pending = cut.length;
  for (const [id, text] of cut) {
    const fit = fitQuoted(text, EXTRACTED_INDENT, Math.floor(remaining / pending));
    fits.set(id, fit);
    remaining -= fit.size;
    pending--;
  }
  return fits;
}

/**
 * Isola conteúdo não confiável num bloco `<untrusted-content>` de várias linhas.
 *
 * Exportada para reutilização por outras superfícies do core (ex.: a tool MCP
 * `get_attachment_text`, M3-13) que devolvem texto multi-linha derivado do
 * Redmine e precisam da MESMA marcação anti prompt-injection, sem duplicá-la.
 *
 * @param text - Conteúdo derivado do Redmine.
 * @returns Bloco fence pronto para inserção como seção.
 */
export function fenceBlock(text: string): string {
  return fenceSection([text]);
}

/**
 * Isola conteúdo não confiável numa fence inline (uma linha).
 *
 * Exportada para ser reutilizada por outros renderizadores do bundle (ex.: a
 * lista compacta de resultados de busca, M1-13) sem duplicar a marcação
 * anti prompt-injection.
 *
 * Todo fim de linha vira `\n`, como nos blocos ({@link unifyBreaks}).
 *
 * @param text - Conteúdo derivado do Redmine.
 * @returns Fence inline `<untrusted-content>...</untrusted-content>`.
 */
export function fenceInline(text: string): string {
  return `<untrusted-content>${visibleControls(neutralizeFence(unifyBreaks(text)))}</untrusted-content>`;
}

/** Nome cru de uma ref, ou o placeholder de desconhecido para a ref degradada (`id === 0`). */
function knownName(ref: RedmineRef): string {
  return ref.id === 0 ? t('empty.unknown') : ref.name;
}

/**
 * Nome legível de uma ref obrigatória, tratando degradação. Sai fora de bloco, por isso
 * passa por `oneLine`; a sanitização completa dos nomes é da M8 (#282/#283).
 *
 * @param ref - Ref do contrato (possivelmente o placeholder `id === 0`).
 * @returns Nome real ou "(desconhecido)" para o placeholder degradado.
 */
function refName(ref: RedmineRef): string {
  return oneLine(knownName(ref));
}

/** Nome de uma ref opcional; ausência → "(nenhum)", degradada → "(desconhecido)". */
function optionalRefName(ref: RedmineRef | undefined): string {
  return ref === undefined ? t('empty.none') : refName(ref);
}

/**
 * Valor de um custom field numa linha: entidades decodificadas e achatado item a item
 * (multi-valor → lista separada por vírgula). Vazio (`''`) = nada além de espaço em branco
 * depois disso: `null`, `''`, só espaços, quebras ou `&nbsp;`, lista sem item visível.
 */
function customFieldText(value: CustomField['value']): string {
  if (value === null) {
    return '';
  }
  if (!Array.isArray(value)) {
    return redmineLine(value);
  }
  const items: string[] = [];
  for (const item of value) {
    const text = redmineLine(item);
    if (text !== '') {
      items.push(text); // item vazio não deixa vírgula pendurada
    }
  }
  return items.join(', ');
}

/** Título, nota de topo (explica a tag uma vez), assunto (fenced, uma linha) e metadados estruturais. */
function renderHeader(issue: Issue, dates: DateFormats): string {
  const lines: string[] = [`# ${t('bundle.issueTitle', { id: issue.id })}`, '', `_${t('bundle.untrustedNote')}_`, ''];
  lines.push(`## ${t('section.subject')}`, '', fenceSection([redmineLine(issue.subject)]), '');
  lines.push(`## ${t('section.metadata')}`, '');
  lines.push(`- **${t('field.project')}:** ${refName(issue.project)}`);
  lines.push(`- **${t('field.tracker')}:** ${refName(issue.tracker)}`);
  lines.push(`- **${t('field.status')}:** ${refName(issue.status)}`);
  lines.push(`- **${t('field.priority')}:** ${refName(issue.priority)}`);
  lines.push(`- **${t('field.author')}:** ${refName(issue.author)}`);
  lines.push(`- **${t('field.assignee')}:** ${optionalRefName(issue.assigned_to)}`);
  // Data inválida sai como veio do Redmine: fora de bloco, numa linha e sem tag.
  lines.push(`- **${t('field.createdOn')}:** ${oneLine(formatDateTime(dates, issue.created_on))}`);
  lines.push(`- **${t('field.updatedOn')}:** ${oneLine(formatDateTime(dates, issue.updated_on))}`);
  // As horas não levam offset: o fuso é declarado uma vez, para o leitor saber em que hora está.
  lines.push(`- **${t('field.timeZone')}:** ${dates.time.resolvedOptions().timeZone}`);
  if (issue.done_ratio !== undefined) lines.push(`- **${t('field.doneRatio')}:** ${issue.done_ratio}%`);
  if (issue.start_date !== undefined) {
    const startDate = formatPureDate(dates, issue.start_date) ?? oneLine(issue.start_date);
    lines.push(`- **${t('field.startDate')}:** ${startDate}`);
  }
  if (issue.due_date !== undefined) {
    const dueDate = formatPureDate(dates, issue.due_date) ?? oneLine(issue.due_date);
    lines.push(`- **${t('field.dueDate')}:** ${dueDate}`);
  }
  return lines.join('\n');
}

/** Seção de descrição: um bloco só, com as quebras de linha do próprio texto; placeholder quando ausente. */
function renderDescription(issue: Issue): string {
  const title = `## ${t('section.description')}`;
  if (issue.description === undefined) {
    return `${title}\n\n_${t('empty.noDescription')}_`;
  }
  return `${title}\n\n${fenceSection([decodeEntitiesOutsideCode(issue.description)])}`;
}

/**
 * Seção de custom fields: um bloco só, uma linha `nome: valor` por campo.
 * O nome também vem da instância, por isso fica dentro do bloco; nome e valor
 * passam por `flatten` para não forjar a linha vizinha. Campo vazio some do
 * bloco e entra na contagem de omitidos, fora dele (#275); o JSON mantém todos.
 */
function renderCustomFields(issue: Issue): string {
  const title = `## ${t('section.customFields')}`;
  if (issue.custom_fields.length === 0) {
    return `${title}\n\n_${t('empty.none')}_`;
  }
  const lines: string[] = [];
  let emptyCount = 0;
  for (const field of byId(issue.custom_fields)) {
    const value = customFieldText(field.value);
    if (value === '') {
      emptyCount++;
    } else {
      lines.push(`${redmineLine(field.name)}: ${value}`);
    }
  }
  const parts = [title];
  if (lines.length > 0) {
    parts.push(fenceSection(lines));
  }
  if (emptyCount > 0) {
    parts.push(`_${t('empty.omittedCustomFields', { count: emptyCount })}_`);
  }
  return parts.join('\n\n');
}

/** Um lado de uma alteração numa linha só; início/prazo em data pura válida saem no formato do idioma. */
function journalDetailSide(
  detail: JournalDetail,
  raw: string | null | undefined,
  issue: Issue,
  lookups: DetailLookups | undefined,
  dates: DateFormats,
): string {
  const part = journalDetailValue(detail, raw, issue, lookups);
  if (part === undefined) {
    return ABSENT_VALUE;
  }
  const text = redmineLine(part.text); // o nome resolvido também vem da instância
  if (detail.property === 'attr' && PURE_DATE_ATTRS.has(detail.name)) {
    return formatPureDate(dates, text) ?? text;
  }
  return text;
}

/**
 * Uma entrada de journal: cabeçalho (data e autor) fora do bloco; alterações e nota num bloco só.
 *
 * Uma alteração por linha (`campo: antes → depois`), cada parte achatada por `flatten`. A
 * marca `trusted` da semântica não importa aqui: tudo entra no bloco, e o rótulo nosso
 * dentro dele não faz mal. A nota vem depois, citada por `quoteLines` (o `> ` entra depois
 * da neutralização): assim ela não imita `- Status:`, `###` nem uma alteração. Sem nota nem
 * alterações, o placeholder fica fora, sem bloco vazio.
 */
function renderJournal(journal: Journal, issue: Issue, lookups: DetailLookups | undefined, dates: DateFormats): string {
  const createdOn = oneLine(formatDateTime(dates, journal.created_on));
  const header = `### ${t('section.journal', { id: journal.id })} — ${createdOn} — ${optionalRefName(journal.user)}`;
  const lines: BlockLine[] = [];
  for (const detail of journal.details) {
    const label = redmineLine(journalDetailLabel(detail, issue).text);
    const from = journalDetailSide(detail, detail.old_value, issue, lookups, dates);
    const to = journalDetailSide(detail, detail.new_value, issue, lookups, dates);
    lines.push(`${label}: ${from} → ${to}`);
  }
  if (journal.notes !== undefined) {
    for (const line of quoteLines(decodeEntitiesOutsideCode(journal.notes))) {
      lines.push(line); // laço, não spread: nota enorme estouraria a pilha
    }
  }
  if (lines.length === 0) {
    return `${header}\n\n_${t('empty.noChanges')}_`;
  }
  return `${header}\n\n${fenceSection(lines)}`;
}

/** Seção de histórico — journals em ordem cronológica estável (created_on, id). */
function renderJournals(issue: Issue, lookups: DetailLookups | undefined, dates: DateFormats): string {
  const title = `## ${t('section.history')}`;
  if (issue.journals.length === 0) {
    return `${title}\n\n_${t('empty.none')}_`;
  }
  const ordered = [...issue.journals]
    .sort(compareJournals)
    .map((journal) => renderJournal(journal, issue, lookups, dates));
  return [title, ...ordered].join('\n\n');
}

/**
 * Tipo direcional lido do lado `issue_to`: o Redmine guarda a relação uma vez só e a
 * devolve igual nas duas issues. Map, e não objeto, para `constructor` não casar herdado.
 */
const INVERSE_RELATION_TYPES = new Map([
  ['blocks', 'blocked'],
  ['blocked', 'blocks'],
  ['precedes', 'follows'],
  ['follows', 'precedes'],
  ['duplicates', 'duplicated'],
  ['duplicated', 'duplicates'],
  ['copied_to', 'copied_from'],
  ['copied_from', 'copied_to'],
]);

/**
 * Seção de relações: um bloco, uma linha por relação, sempre apontando para o outro
 * lado. Do lado `issue_to` o tipo direcional sai invertido; `relates` e tipos de
 * plugin saem como vieram. O tipo é texto da instância (o normalize não o valida),
 * por isso entra achatado no bloco.
 */
function renderRelations(issue: Issue): string {
  const title = `## ${t('section.relations')}`;
  if (issue.relations.length === 0) {
    return `${title}\n\n_${t('empty.relations')}_`;
  }
  const lines: string[] = [];
  for (const rel of byId(issue.relations)) {
    let type = rel.relation_type;
    let otherId = rel.issue_to_id;
    if (rel.issue_to_id === issue.id) {
      type = INVERSE_RELATION_TYPES.get(type) ?? type;
      otherId = rel.issue_id;
    }
    const delay = rel.delay === undefined || rel.delay === null ? '' : ` (${t('relation.delay', { days: rel.delay })})`;
    lines.push(`- **${redmineLine(type)}** → ${t('bundle.issueRef', { id: otherId })}${delay}`);
  }
  return `${title}\n\n${fenceSection(lines)}`;
}

/** Seção do pai — só o número, montado por nós: fica fora de bloco. */
function renderParent(issue: Issue): string {
  const title = `## ${t('section.parent')}`;
  if (issue.parent === undefined) {
    return `${title}\n\n_${t('empty.parent')}_`;
  }
  return `${title}\n\n- ${t('bundle.issueRef', { id: issue.parent.id })}`;
}

/**
 * Linha de uma issue-filha: número, tracker e assunto achatados; o que ficar vazio some.
 * O tracker não passa por `refName`: o `oneLine` neutralizaria antes do `fenceSection`.
 */
function renderChild(child: IssueChild): string {
  let line = `- ${t('bundle.issueRef', { id: child.id })}`;
  const tracker = child.tracker === undefined ? '' : redmineLine(knownName(child.tracker));
  if (tracker !== '') {
    line += ` [${tracker}]`;
  }
  const subject = redmineLine(child.subject ?? '');
  if (subject !== '') {
    line += ` ${subject}`;
  }
  return line;
}

/** Seção de sub-issues: um bloco, uma linha por filha, na ordem do id. */
function renderChildren(issue: Issue): string {
  const title = `## ${t('section.children')}`;
  if (issue.children.length === 0) {
    return `${title}\n\n_${t('empty.children')}_`;
  }
  const lines: string[] = [];
  for (const child of byId(issue.children)) {
    lines.push(renderChild(child));
  }
  return `${title}\n\n${fenceSection(lines)}`;
}

/**
 * Renderiza as linhas de "Artefatos" de uma extração (M4-08) — ex.: o keyframe de
 * vídeo. Emite só a REFERÊNCIA (tipo + caminho no cache local); o binário NUNCA é
 * embutido (ADR-002). O caminho é dado NOSSO (deriva de id/digest hex do anexo) e
 * fica no bloco dos anexos com o resto do item. A URL do Redmine do anexo já consta
 * na linha "URL", completando a referência path-de-cache + URL.
 *
 * @param artifacts - Artefatos derivados da extração.
 * @returns Linhas Markdown a concatenar ao bloco do anexo (vazio se não houver).
 */
function renderArtifacts(artifacts: ExtractionResult['artifacts']): string[] {
  if (artifacts === undefined || artifacts.length === 0) return [];
  const lines = [`  - ${t('attachment.artifacts')}:`];
  for (const art of artifacts) {
    const mime = art.mime === undefined ? '' : ` (${art.mime})`;
    lines.push(`    - ${art.kind}: ${art.path}${mime}`);
  }
  return lines;
}

/**
 * Linhas "Texto extraído" de um anexo (M3-10), dentro do bloco dos anexos. O texto
 * mantém as quebras, mas cada linha sai citada por `quoteLines` (o `    > ` entra
 * depois da neutralização): sem isso, um texto de vários anexos forjaria a linha
 * `- **Anexo #…**` do vizinho, e uma tag aberta comeria o `>` da linha seguinte.
 * O texto cabe na parte do anexo no teto da seção ({@link fitExtractedTexts}, #369): acima dela, para numa quebra
 * de linha (ou no meio de uma linha enorme) e a nota do catálogo sai fora da citação, apontando
 * o JSON; sem nada a citar até ali, a nota diz que o texto foi omitido.
 * Texto que só tem espaço e quebra (inclusive NEL e FS/GS/RS) conta como sem texto.
 * Sem texto (skip/falha/unsupported), mostra `status` + `reason`/`hint` — assim o
 * bundle continua saindo e, no caso de tesseract ausente, DIZ como instalar.
 * Artefatos derivados (keyframe, M4-08) são REFERENCIADOS ao final, sem embutir.
 *
 * @param result - Resultado da extração do anexo.
 * @param fit - Corte do texto no teto da seção; `undefined` se não há texto.
 * @returns Linhas a concatenar às do anexo.
 */
function renderExtraction(result: ExtractionResult, fit: QuoteFit | undefined): BlockLine[] {
  const lines: BlockLine[] = [`  - ${t('attachment.extractedText')} (${result.status}):`];
  const artifacts = renderArtifacts(result.artifacts);
  const reason = result.metadata?.['reason'];
  const hint = result.metadata?.['hint'];
  const total = (result.text ?? '').length;
  const quoted = fit === undefined ? [] : quoteLines(fit.text, EXTRACTED_INDENT);
  if (fit !== undefined && (quoted.length > 0 || fit.truncated)) {
    for (const line of quoted) {
      lines.push(line);
    }
    if (fit.truncated) {
      const note = quoted.length === 0 ? t('attachment.omitted', { total }) : t('attachment.truncated', { shown: fit.text.length, total });
      lines.push(`    - _${note}_`);
    }
  } else {
    if (typeof reason === 'string') lines.push(`    - ${t('attachment.reason')}: ${flatten(reason)}`);
    if (typeof hint === 'string') lines.push(`    - ${flatten(hint)}`);
    if (typeof reason !== 'string' && typeof hint !== 'string' && artifacts.length === 0) {
      lines.push(`    - _${t('empty.noText')}_`);
    }
  }
  for (const line of artifacts) {
    lines.push(line);
  }
  return lines;
}

/**
 * Linhas de um anexo: id, tamanho, nome e descrição achatados, URL de download do
 * Redmine (filename percent-encoded, uma linha só) e, havendo extração (M3-10), o
 * "Texto extraído".
 *
 * @param att - Anexo normalizado.
 * @param baseUrl - Base URL do Redmine.
 * @param extractions - Extrações por anexo; `undefined` = sem extração.
 * @param fits - Corte do texto extraído de cada anexo ({@link fitExtractedTexts}).
 * @returns Linhas a concatenar ao bloco dos anexos.
 */
function renderAttachment(att: Attachment, baseUrl: string, extractions: ExtractionMap | undefined, fits: ReadonlyMap<number, QuoteFit>): BlockLine[] {
  // toWellFormed: surrogate órfão vira U+FFFD; o encodeURIComponent o recusaria com URIError.
  const url = `${baseUrl}/attachments/download/${att.id}/${encodeURIComponent(att.filename.toWellFormed())}`;
  const lines: BlockLine[] = [`- **${t('attachment.title', { id: att.id })}** — ${t('attachment.size', { size: att.filesize })}`];
  lines.push(`  - ${t('attachment.name')}: ${redmineLine(att.filename)}`);
  lines.push(`  - ${t('attachment.url')}: ${url}`);
  if (att.description !== undefined) lines.push(`  - ${t('attachment.description')}: ${redmineLine(att.description)}`);
  const extraction = extractions?.get(att.id);
  if (extraction !== undefined) {
    // Laço, não spread: o texto extraído pode ter centenas de milhares de linhas e estouraria a pilha.
    for (const line of renderExtraction(extraction, fits.get(att.id))) {
      lines.push(line);
    }
  }
  return lines;
}

/** Seção de anexos: um bloco com todos, ordenados por id, e um só teto para o texto extraído de todos. */
function renderAttachments(issue: Issue, baseUrl: string, extractions: ExtractionMap | undefined): string {
  const title = `## ${t('section.attachments')}`;
  if (issue.attachments.length === 0) {
    return `${title}\n\n_${t('empty.none')}_`;
  }
  const sorted = byId(issue.attachments);
  const texts = new Map<number, string>();
  for (const att of sorted) {
    const text = extractions?.get(att.id)?.text;
    if (typeof text === 'string' && text !== '') {
      texts.set(att.id, text);
    }
  }
  const fits = fitExtractedTexts(texts);
  const lines: BlockLine[] = [];
  for (const att of sorted) {
    for (const line of renderAttachment(att, baseUrl, extractions, fits)) {
      lines.push(line);
    }
    // Id repetido (servidor hostil): o texto sai uma vez só, senão cada repetição citaria de novo e furaria o teto.
    const fit = fits.get(att.id);
    if (fit !== undefined) {
      fits.set(att.id, { text: '', size: 0, truncated: fit.truncated || fit.size > 0 });
    }
  }
  return `${title}\n\n${fenceSection(lines)}`;
}

/**
 * Empacota uma issue normalizada num documento Markdown determinístico.
 *
 * O corpo é byte-idêntico entre execuções do mesmo estado (ordenação estável
 * reutilizada do JSON + ausência de `generated_at`). Todo conteúdo textual
 * derivado do Redmine é isolado em fences `<untrusted-content>`.
 *
 * @param issue - Issue normalizada (ver `src/normalize`).
 * @param meta - Base URL do Redmine e versão da ferramenta.
 * @returns Documento Markdown completo, terminado por uma quebra de linha.
 * @example
 * const md = buildMarkdownBundle(issue, {
 *   baseUrl: 'https://redmine.example',
 *   toolVersion: TOOL_VERSION,
 * });
 */
export function buildMarkdownBundle(issue: Issue, meta: MarkdownBundleMeta): string {
  const dates = dateFormats(meta.timeZone);
  const sections: string[] = [
    renderHeader(issue, dates),
    renderDescription(issue),
    renderCustomFields(issue),
    renderJournals(issue, meta.lookups, dates),
    renderRelations(issue),
    renderParent(issue),
    renderChildren(issue),
    renderAttachments(issue, meta.baseUrl, meta.extractions),
    `---\n\n_${t('bundle.packedBy', { version: meta.toolVersion })}_`,
  ];
  return `${sections.join('\n\n')}\n`;
}
