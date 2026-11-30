// @ts-check
//
// seed-projects.mjs — 2º projeto do seed e as versões/categorias de cada projeto (#256).
//
// Material do bundle legível (ADR-006): nomes de projeto, versão e categoria no
// lugar de ids, inclusive nas trocas entre projetos (#258). Os nomes não se
// repetem entre projetos, para cada um apontar para uma entidade só. Idempotente
// pela marca de seed-helpers.mjs (identifier do projeto, nome da versão/categoria).

import { api, ensureByMarker, log } from './seed-helpers.mjs';

/** Identifier do 2º projeto (trackers habilitados, membership de seed-bruno). */
export const SECOND_PROJECT = 'rc-fixtures-2';

/**
 * @typedef {'rc-fixtures' | typeof SECOND_PROJECT} ProjectIdentifier
 * @typedef {'versions' | 'categories'} Collection
 * @typedef {[string, string, ...string[]]} Names >= 2 nomes por coleção
 * @typedef {{ id: number, versions: Record<string, number>, categories: Record<string, number> }} ProjectIds
 */

/**
 * Projetos do seed por identifier; o nome de cada versão/categoria é a marca.
 * @type {Record<ProjectIdentifier, { name: string, versions: Names, categories: Names }>}
 */
export const PROJECT_FIXTURES = {
  'rc-fixtures': {
    name: 'RC Fixtures', // já criado pelo ensureProject do seed.mjs
    versions: ['[seed] v1.0', '[seed] v2.0'],
    categories: ['[seed] Backend', '[seed] Frontend'],
  },
  [SECOND_PROJECT]: {
    name: 'RC Fixtures 2',
    versions: ['[seed] P2 v1.0', '[seed] P2 v2.0'],
    categories: ['[seed] P2 Infra', '[seed] P2 Docs'],
  },
};

/**
 * Coleções por projeto: tipo da marca, caminho/lista na REST e chave do corpo do POST.
 * @type {Record<Collection, { kind: string, path: string, key: string }>}
 */
const COLLECTIONS = {
  versions: { kind: 'version', path: 'versions', key: 'version' },
  categories: { kind: 'category', path: 'issue_categories', key: 'issue_category' },
};

/**
 * POST que precisa responder 201; devolve a entidade criada.
 * @param {string} path
 * @param {string} key chave da entidade no corpo e na resposta
 * @param {Record<string, unknown>} entity
 */
async function create(path, key, entity) {
  const created = await api('POST', path, { [key]: entity });
  if (created.status !== 201) {
    throw new Error(`POST ${path} falhou: status ${created.status} — ${created.text.slice(0, 300)}`);
  }
  return created.json?.[key];
}

/** Ids de todos os trackers da instância, para habilitar no projeto novo. */
async function trackerIds() {
  const got = await api('GET', '/trackers.json');
  if (got.status !== 200) {
    throw new Error(`GET /trackers.json falhou: status ${got.status}`);
  }
  const ids = [];
  for (const tracker of got.json?.trackers ?? []) {
    ids.push(tracker.id);
  }
  return ids;
}

/**
 * Garante os projetos de PROJECT_FIXTURES (com todos os trackers) e as versões e
 * categorias de cada um.
 * @returns {Promise<Record<ProjectIdentifier, ProjectIds>>}
 *   ids por identifier; versões e categorias por nome
 */
export async function ensureProjectFixtures() {
  /** @type {Record<string, ProjectIds>} */
  const projects = {};
  for (const identifier in PROJECT_FIXTURES) {
    const fixtures = PROJECT_FIXTURES[/** @type {ProjectIdentifier} */ (identifier)];
    // rc-fixtures já vem do ensureProject do seed.mjs (roda antes): aqui só se obtém o id.
    // Chamada avulsa (#258) deve vir depois do ensureProject. Projeto já existente sem
    // trackers não é corrigido; assertProjectFixtures avisa.
    const project = await ensureByMarker('project', identifier, async () => {
      const newProject = { name: fixtures.name, identifier, is_public: true, tracker_ids: await trackerIds() };
      return create('/projects.json', 'project', newProject);
    });
    /** @type {ProjectIds} */
    const ids = { id: project.id, versions: {}, categories: {} };
    for (const collection in COLLECTIONS) {
      const collectionKey = /** @type {Collection} */ (collection);
      const { kind, path, key } = COLLECTIONS[collectionKey];
      for (const name of fixtures[collectionKey]) {
        const entity = await ensureByMarker(kind, name, async () => {
          const newEntity = { name };
          return create(`/projects/${identifier}/${path}.json`, key, newEntity);
        }, identifier);
        ids[collectionKey][name] = entity.id;
      }
    }
    projects[identifier] = ids;
  }
  // o laço acima preencheu cada ProjectIdentifier
  return /** @type {Record<ProjectIdentifier, ProjectIds>} */ (projects);
}

/**
 * Asserções via GET, só sobre as entidades daqui: cada versão/categoria de
 * PROJECT_FIXTURES no seu projeto e o 2º projeto com trackers habilitados.
 * A lista de versões inclui as compartilhadas de outros projetos; só conta a do próprio.
 */
export async function assertProjectFixtures() {
  for (const identifier in PROJECT_FIXTURES) {
    const project = await api('GET', `/projects/${identifier}.json`);
    if (project.status !== 200) {
      throw new Error(`ASSERT ${identifier}: GET projeto esperado 200, obtido ${project.status}`);
    }
    const projectId = project.json?.project?.id;
    for (const collection in COLLECTIONS) {
      const collectionKey = /** @type {Collection} */ (collection);
      const { kind, path } = COLLECTIONS[collectionKey];
      const got = await api('GET', `/projects/${identifier}/${path}.json`);
      if (got.status !== 200) {
        throw new Error(`ASSERT ${identifier}: GET ${path} esperado 200, obtido ${got.status}`);
      }
      /** @type {Record<string, boolean>} */
      const present = {};
      for (const item of got.json?.[path] ?? []) {
        if (item.project?.id === projectId) {
          present[item.name] = true;
        }
      }
      for (const name of PROJECT_FIXTURES[/** @type {ProjectIdentifier} */ (identifier)][collectionKey]) {
        if (!present[name]) {
          throw new Error(`ASSERT ${identifier}: ${kind} '${name}' ausente`);
        }
      }
    }
  }
  const project = await api('GET', `/projects/${SECOND_PROJECT}.json?include=trackers`);
  const trackers = project.json?.project?.trackers?.length ?? 0;
  if (project.status !== 200 || trackers < 1) {
    throw new Error(`ASSERT ${SECOND_PROJECT}: esperado trackers >= 1, obtido ${trackers} (status ${project.status})`);
  }
  log(`asserções OK: versões e categorias do seed nos 2 projetos; ${SECOND_PROJECT} com ${trackers} trackers`);
}
