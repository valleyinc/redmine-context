// @ts-check
//
// reference-fences.mjs — meta do M7 (#213): o bundle de referência sintético
// (tests/fixtures/reference-bundle.json) sai com no máximo 8 fences. Antes do
// M7-03 eram 26. Uma fonte só para o teste de unidade (bundle de src) e para os
// dois runners de e2e (bundle de dist): e2e.mjs local e e2e-ci.mjs no CI.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @typedef {any} Json fixture JSON crua, sem esquema */

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'tests', 'fixtures', 'reference-bundle.json');

export const REFERENCE_FENCE_GOAL = 8; // eram 26 antes do M7-03

/** @returns {{ issue: Json, extractions: [number, Json][] }} a fixture do bundle de referência */
export function readReferenceBundle() {
  return JSON.parse(readFileSync(FIXTURE, 'utf8'));
}

/**
 * Conta só as aberturas de bloco: a tag ocupa a linha inteira. A tag citada no
 * meio de um texto (a nota de topo, por exemplo) não conta.
 * @param {string} markdown
 */
export function countFenceOpenings(markdown) {
  return markdown.match(/^<untrusted-content>$/gm)?.length ?? 0;
}

/**
 * Monta o bundle de referência com o builder recebido e falha acima da meta.
 * @param {(issue: Json, meta: Json) => string} buildMarkdownBundle o de src nos testes, o de dist no e2e
 * @returns {number} fences abertas no Markdown
 */
export function assertReferenceFences(buildMarkdownBundle) {
  const reference = readReferenceBundle();
  const meta = { baseUrl: 'https://redmine.example', toolVersion: 'e2e', timeZone: 'UTC', extractions: new Map(reference.extractions) };
  const fences = countFenceOpenings(buildMarkdownBundle(reference.issue, meta));
  if (fences > REFERENCE_FENCE_GOAL) {
    throw new Error(
      `bundle de referência com ${fences} fences <untrusted-content>; ` +
        `a meta do M7 é ≤ ${REFERENCE_FENCE_GOAL} (eram 26 antes do M7-03)`,
    );
  }
  return fences;
}
