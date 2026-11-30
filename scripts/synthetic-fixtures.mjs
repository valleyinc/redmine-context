#!/usr/bin/env node
// @ts-check
//
// synthetic-fixtures.mjs — Gera tests/fixtures/redmine-e2e/interactions.synthetic.json,
// as variantes 4.x/5.x SINTÉTICAS da gravação 6.x (#262). Sem rede nem Docker:
// só lê o interactions.json versionado e aplica scripts/lib/synthetic-variants.mjs.
// Rode de novo sempre que o interactions.json for regravado (npm run record:fixtures);
// tests/scripts/synthetic-variants.test.ts falha se o arquivo sintético ficar velho.
//
// Uso: npm run synthetic:fixtures

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { serializedVariants } from './lib/synthetic-variants.mjs';

const RECORDING = fileURLToPath(new URL('../tests/fixtures/redmine-e2e/interactions.json', import.meta.url));
const OUT_FILE = fileURLToPath(new URL('../tests/fixtures/redmine-e2e/interactions.synthetic.json', import.meta.url));

/**
 * Loga uma linha em stderr (o eslint proíbe console; script de infra).
 * @param {string} msg
 */
function log(msg) {
  process.stderr.write(`[synthetic] ${msg}\n`);
}

const recording = JSON.parse(await readFile(RECORDING, 'utf8'));
const text = serializedVariants(recording);
await writeFile(OUT_FILE, text, 'utf8');
log(`OK: ${JSON.parse(text).interactions.length} interações sintéticas (4.x/5.x) em ${OUT_FILE}`);
