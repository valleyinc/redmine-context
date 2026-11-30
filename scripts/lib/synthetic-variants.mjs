// @ts-check
//
// synthetic-variants.mjs — variantes 4.x/5.x SINTÉTICAS da gravação 6.x (#262).
//
// O stack de teste só sobe Redmine 6.x; a ferramenta também lê 4.x e 5.x com
// não-admin (ADR-006). Estas variantes simulam o que muda nessas versões a partir
// da gravação real, e NUNCA se passam por ela: arquivo separado, `synthetic` em
// cada interação, `generatedWith` no lugar de `recordedWith`, e o replay real não
// as lê. Cada versão modela o release mais antigo da linha (4.x = 4.0, 5.x = 5.0)
// — o payload mais pobre que o cliente pode encontrar:
//   - saem os campos que entraram depois desse release (FIELDS_ADDED, com a fonte);
//   - `digest` sai de todo anexo;
//   - no 4.x as memberships viram 403: o não-admin sem `manage_members` pode não
//     listá-las (risco do PLANO, incerto) e o cliente degrada para /users/:id.

import { membershipRequests } from './record-plan.mjs';

/** @typedef {any} Json corpo JSON cru gravado do Redmine, sem esquema */

/** Release que cada variante modela. */
const MODELED_RELEASE = { '4.x': 4.0, '5.x': 5.0 };

/**
 * Release em que o campo entrou, pela chave do objeto (ou lista) que o contém.
 * Fonte: changelog do Redmine (wiki Changelog_4_1 … Changelog_6_0), número da issue.
 * @type {Record<string, Record<string, number>>}
 */
const FIELDS_ADDED = {
  issue: { allowed_statuses: 5.0 }, // #24976 (5.0.0); só com include=allowed_statuses
  status: { is_closed: 5.0 }, // #15855 (5.0.0): aberto/fechado na resposta de issues
  issues: { total_estimated_hours: 5.0, spent_hours: 5.0, total_spent_hours: 5.0 }, // #34857 (5.0.0), só na LISTA
  journals: { updated_on: 6.0, updated_by: 6.0 }, // #40449 (6.0.0)
  attachments: { digest: Infinity }, // nenhum changelog o expõe e a gravação 6.x não o traz: nunca garantido
  attachment: { digest: Infinity }, // o mesmo, na resposta avulsa de /attachments/:id
  trackers: { description: 4.1, enabled_standard_fields: 5.0 }, // #442 (4.1.0, sem item de API: incerto) e #35505 (5.0.0)
  issue_statuses: { description: 5.1 }, // #2568 (5.1.0, sem item de API: incerto)
  issue_priorities: { active: 4.1 }, // #31559 (4.1.0)
  versions: { wiki_page_title: 4.1, estimated_hours: 4.1, spent_hours: 4.1 }, // #26237 e #32242 (4.1.0)
  custom_fields: { description: 5.1, editable: 5.1 }, // #37617 (5.1.0) e #41935 (5.1.8)
};

const MEMBERSHIP_REQUESTS = membershipRequests();
/** Caminhos de memberships da allowlist, para tirar os 200 gravados do 4.x. @type {Record<string, true>} */
const MEMBERSHIP_PATHS = {};
for (const request of MEMBERSHIP_REQUESTS) {
  MEMBERSHIP_PATHS[request.path] = true;
}

/**
 * Cópia do valor sem os campos que entraram depois de `release`.
 * @param {unknown} value
 * @param {string} parentKey chave que contém `value` (vale para cada item de uma lista)
 * @param {number} release
 * @returns {Json}
 */
function withoutNewerFields(value, parentKey, release) {
  if (Array.isArray(value)) {
    const items = [];
    for (const item of value) {
      items.push(withoutNewerFields(item, parentKey, release));
    }
    return items;
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  const added = FIELDS_ADDED[parentKey] ?? {};
  /** @type {Record<string, unknown>} */
  const copy = {};
  const fields = /** @type {Record<string, unknown>} */ (value);
  for (const key in fields) {
    const addedIn = added[key];
    if (addedIn === undefined || addedIn <= release) {
      copy[key] = withoutNewerFields(fields[key], key, release);
    }
  }
  return copy;
}

/**
 * Arquivo de variantes sintéticas a partir da gravação 6.x (não muda a origem).
 * @param {{ schemaVersion: string, baseUrl: string, baseIssueIds: number[], attachment: object,
 *   interactions: Array<Record<string, Json>> }} recording
 */
export function syntheticVariants(recording) {
  const interactions = [];
  for (const version in MODELED_RELEASE) {
    const release = MODELED_RELEASE[/** @type {keyof typeof MODELED_RELEASE} */ (version)];
    for (const interaction of recording.interactions) {
      if (version === '4.x' && MEMBERSHIP_PATHS[interaction.path]) {
        continue;
      }
      interactions.push({ synthetic: version, ...withoutNewerFields(interaction, '', release) });
    }
    if (version === '4.x') {
      for (const request of MEMBERSHIP_REQUESTS) {
        const forbidden = {
          synthetic: version,
          case: request.case,
          method: 'GET',
          path: request.path,
          query: request.query,
          status: 403,
          statusText: 'Forbidden',
          bodyKind: 'json',
          body: null,
        };
        interactions.push(forbidden);
      }
    }
  }
  return {
    schemaVersion: recording.schemaVersion,
    synthetic: true,
    generatedWith: 'scripts/synthetic-fixtures.mjs',
    derivedFrom: 'tests/fixtures/redmine-e2e/interactions.json',
    note:
      'SINTÉTICO: NÃO é gravação de Redmine 4.x/5.x real (#262). Derivado da gravação 6.x ' +
      'tests/fixtures/redmine-e2e/interactions.json por scripts/lib/synthetic-variants.mjs: 4.x modela o 4.0 ' +
      'e 5.x o 5.0, sem os campos que entraram depois (fonte de cada um no gerador); digest fora de todo anexo; ' +
      'no 4.x as memberships dos projetos do seed dão 403 (não-admin sem manage_members). ' +
      'Regerar depois de regravar a 6.x: npm run synthetic:fixtures.',
    baseUrl: recording.baseUrl,
    baseIssueIds: recording.baseIssueIds,
    attachment: recording.attachment,
    interactions,
  };
}

/**
 * Texto do arquivo sintético, como o script o grava (2 espaços, newline final).
 * @param {Parameters<typeof syntheticVariants>[0]} recording
 */
export function serializedVariants(recording) {
  return JSON.stringify(syntheticVariants(recording), null, 2) + '\n';
}
