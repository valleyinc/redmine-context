/**
 * Lista compacta em Markdown dos resultados da tool `search_issues` (M1-13).
 *
 * Diferente do bundle completo de uma issue (#16), aqui cada resultado é UMA
 * linha: id, status, responsável e assunto. A consulta e os resultados ficam num
 * único bloco `<untrusted-content>` (ADR-006, decisões 1 e 2, #272), com cada
 * valor achatado para não forjar a linha vizinha; a nota de topo explica a tag.
 *
 * Determinístico: nenhum timestamp; a ordem é a recebida do chamador (que já
 * reflete a ordenação do Redmine). Avisos de degradação (ex.: `/search`
 * indisponível) são texto nosso e saem fora do bloco, atendendo ao "aviso no payload".
 */

import { t } from '../i18n/index.js';
import { fenceSection, flatten } from './fence.js';

/** Item compacto de um resultado de busca (status/responsável já resolvidos). */
export interface SearchListItem {
  /** Id da issue. */
  id: number;
  /** Assunto derivado do Redmine; `null` deixa a linha terminar no responsável. */
  subject: string | null;
  /** Nome do status. */
  status: string;
  /** Nome do responsável, ou placeholder de ausência. */
  assignee: string;
}

/** Metadados de renderização da lista: consulta e avisos de degradação. */
export interface SearchListMeta {
  /** Termo full-text usado (entrada arbitrária: vai no bloco, achatado). */
  query?: string | undefined;
  /** Avisos a exibir no corpo (ex.: degradação da busca full-text). */
  warnings?: string[] | undefined;
}

/** Linha de um resultado, com cada valor achatado. */
function renderItem(item: SearchListItem): string {
  const subject = item.subject === null ? '' : ` — ${flatten(item.subject)}`;
  return `- **#${item.id}** — status: ${flatten(item.status)} — responsável: ${flatten(item.assignee)}${subject}`;
}

/**
 * Renderiza a lista compacta de resultados de busca em Markdown.
 *
 * @param items - Itens já resolvidos (status/responsável em nomes legíveis).
 * @param meta - Consulta e avisos de degradação (ver {@link SearchListMeta}).
 * @returns Documento Markdown terminado por uma quebra de linha.
 * @example
 * const md = buildSearchListMarkdown(
 *   [{ id: 1, subject: 'x', status: 'New', assignee: '(nenhum)' }],
 *   { query: 'x' },
 * );
 */
export function buildSearchListMarkdown(items: SearchListItem[], meta: SearchListMeta = {}): string {
  const lines: string[] = [`# Resultados da busca (${items.length})`, '', `_${t('bundle.untrustedNote')}_`, ''];

  const warnings = meta.warnings ?? [];
  for (const warning of warnings) {
    lines.push(`> Aviso: ${warning}`);
  }
  if (warnings.length > 0) {
    lines.push('');
  }

  const blockLines: string[] = [];
  if (meta.query !== undefined && meta.query.length > 0) {
    blockLines.push(`Consulta: ${flatten(meta.query)}`);
  }
  for (const item of items) {
    blockLines.push(renderItem(item));
  }
  if (blockLines.length > 0) {
    lines.push(fenceSection(blockLines), '');
  }
  if (items.length === 0) {
    lines.push('_(nenhum resultado)_');
  }

  return `${lines.join('\n').trimEnd()}\n`; // o bloco termina na tag: só sai a linha em branco final
}
