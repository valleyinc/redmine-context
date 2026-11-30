/**
 * Catálogo de rótulos próprios em pt-BR (ADR-006, decisão 9) — a fonte das chaves
 * de `t()`. Só texto nosso: conteúdo da instância nunca entra aqui. A marcação
 * Markdown (`##`, `**`, `_`) fica no render, não no rótulo.
 */
export const ptBR = {
  'section.subject': 'Assunto',
  'section.metadata': 'Metadados',
  'section.description': 'Descrição',
  'section.history': 'Histórico',
  'section.relations': 'Relações',
  'field.status': 'Status',
  'field.priority': 'Prioridade',
  'field.assignee': 'Responsável',
  'empty.none': '(nenhum)',
  'empty.noDescription': '(sem descrição)',
  'search.title': 'Resultados da busca',
  'search.query': 'Consulta',
} as const;

/** Chave válida do catálogo — chave fora dele é erro de tipo em `t()`. */
export type MessageKey = keyof typeof ptBR;
