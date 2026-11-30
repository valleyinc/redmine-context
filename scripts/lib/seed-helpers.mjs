// @ts-check
//
// seed-helpers.mjs — log, idempotência por marca e atalhos de issue do seed (#254).
// A chamada REST vem do cliente único scripts/lib/redmine-api.mjs (#343).
//
// Marca = valor que identifica uma entidade criada pelo seed: login do usuário,
// identifier do projeto, nome da versão/categoria, prefixo das notes do journal.
// O campo casa com a marca quando é igual a ela ou começa com ela seguida de
// espaço em branco — assim `rc-fixtures` não casa com `rc-fixtures-2`, e `[seed]`
// casa com `[seed] Comentário...`. Antes de criar, `ensureByMarker` lista a
// coleção do tipo (todas as páginas, nas que paginam) e só chama `create` se
// nenhuma entrada tiver a marca.

import { api, redmineFetch } from './redmine-api.mjs';

export { BASE, USER, api } from './redmine-api.mjs';

/** @typedef {any} Json corpo JSON cru do Redmine, sem esquema */
/** @typedef {{ path: string, list: string, field: string, paged?: boolean }} MarkerLookup */

/**
 * Onde listar cada tipo e em qual campo a marca aparece. `{parent}` é o
 * projeto (versão, categoria) ou a issue (journal) dono da coleção.
 * @type {Record<string, MarkerLookup>}
 */
const MARKER_LOOKUP = {
  user: { path: '/users.json?status=*&limit=100', list: 'users', field: 'login', paged: true }, // status=* inclui bloqueados
  project: { path: '/projects.json?limit=100', list: 'projects', field: 'identifier', paged: true },
  version: { path: '/projects/{parent}/versions.json', list: 'versions', field: 'name' },
  category: { path: '/projects/{parent}/issue_categories.json', list: 'issue_categories', field: 'name' },
  journal: { path: '/issues/{parent}.json?include=journals', list: 'journals', field: 'notes' },
  group: { path: '/groups.json', list: 'groups', field: 'name' }, // /groups.json não pagina
};

/** Corpo de resposta curto o bastante para caber numa mensagem de erro. */
const snippet = (/** @type {string} */ text) => text.slice(0, 300);

/**
 * Loga uma linha em stderr (o eslint proíbe console; isto é script de infra).
 * @param {string} msg
 */
export function log(msg) {
  process.stderr.write(`[seed] ${msg}\n`);
}

/**
 * Devolve a entidade do tipo `kind` que tem a marca; se nenhuma tiver, chama
 * `create` e devolve o resultado dele.
 * @param {string} kind user | project | version | category | journal | group
 * @param {string} marker
 * @param {() => Promise<Json>} create
 * @param {string | number} [parent] projeto (version, category) ou issue (journal)
 * @returns {Promise<Json>}
 */
export async function ensureByMarker(kind, marker, create, parent) {
  const lookup = MARKER_LOOKUP[kind];
  if (!lookup) {
    throw new Error(`ensureByMarker: tipo desconhecido '${kind}'`);
  }
  if (typeof marker !== 'string' || marker === '') {
    throw new Error(`ensureByMarker: marca vazia para '${kind}'`);
  }
  if (lookup.path.includes('{parent}') && (parent === undefined || parent === null || parent === '')) {
    throw new Error(`ensureByMarker: '${kind}' exige o parent (projeto ou issue dona)`);
  }
  const label = parent === undefined ? `${kind} ${marker}` : `${kind} ${marker} (${parent})`;
  const found = (await listAll(lookup, parent)).find((item) => hasMarker(item[lookup.field], marker));
  if (found) {
    log(`${label}: já existe`);
    return found;
  }
  const created = await create();
  log(`${label}: criado`);
  return created;
}

/**
 * O campo é a marca ou começa com ela seguida de espaço em branco.
 * @param {unknown} value
 * @param {string} marker
 */
function hasMarker(value, marker) {
  return typeof value === 'string' && (value === marker || (value.startsWith(marker) && /^\s/.test(value.slice(marker.length))));
}

/**
 * Lista a coleção de um tipo; nas que paginam, segue o `offset` até `total_count`.
 * Lança se o GET falhar ou se a resposta não trouxer a lista (criar às cegas duplicaria).
 * @param {MarkerLookup} lookup
 * @param {string | number | undefined} parent
 * @returns {Promise<Json[]>}
 */
async function listAll(lookup, parent) {
  const base = lookup.path.replace('{parent}', () => String(parent));
  /** @type {Json[]} */
  const items = [];
  for (let offset = 0; ; ) {
    const path = lookup.paged ? `${base}&offset=${offset}` : base;
    const got = await api('GET', path);
    if (got.status !== 200) {
      throw new Error(`GET ${path} falhou: status ${got.status} — ${snippet(got.text)}`);
    }
    // Journals vêm dentro da issue; as demais coleções, na raiz.
    const page = (got.json?.issue ?? got.json)?.[lookup.list];
    if (!Array.isArray(page)) {
      throw new Error(`GET ${path}: resposta sem '${lookup.list}'`);
    }
    items.push(...page);
    offset += page.length;
    if (!lookup.paged || page.length === 0 || offset >= (got.json.total_count ?? 0)) {
      return items;
    }
  }
}

/**
 * GET de uma issue com includes opcionais (ex.: 'journals,attachments').
 * @param {number} id
 * @param {string} [include]
 * @returns {Promise<Json>} objeto `issue`
 */
export async function getIssue(id, include) {
  const q = include ? `?include=${include}` : '';
  const got = await api('GET', `/issues/${id}.json${q}`);
  if (got.status !== 200) {
    throw new Error(`GET issue ${id} falhou: status ${got.status} — ${snippet(got.text)}`);
  }
  return got.json.issue;
}

/**
 * PUT de campos numa issue; lança se o Redmine não responder 200/204.
 * @param {number} id
 * @param {Record<string, unknown>} fields conteúdo de `issue`
 * @param {string} what o que está sendo gravado, para a mensagem de erro
 */
export async function putIssue(id, fields, what) {
  const put = await api('PUT', `/issues/${id}.json`, { issue: fields });
  if (put.status !== 204 && put.status !== 200) {
    throw new Error(`PUT ${what} issue ${id} falhou: status ${put.status} — ${snippet(put.text)}`);
  }
}

/**
 * Faz upload de bytes (octet-stream) e retorna o token.
 * @param {Buffer} bytes
 * @returns {Promise<string>}
 */
export async function uploadBytes(bytes) {
  const upload = {
    method: 'POST',
    admin: true,
    headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/json' },
    body: bytes,
  };
  const got = await redmineFetch('/uploads.json', upload);
  const text = got.text ?? '';
  if (got.status !== 201) {
    throw new Error(`POST upload falhou: status ${got.status} — ${snippet(text)}`);
  }
  let token = null;
  try {
    token = JSON.parse(text)?.upload?.token ?? null;
  } catch {
    token = null;
  }
  if (!token) {
    throw new Error('POST upload não retornou token');
  }
  return token;
}
