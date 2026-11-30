// @ts-check
//
// redmine-api.mjs — cliente HTTP único dos scripts (#343): seed, E2E e gravação
// de fixtures chamam a REST do Redmine de teste por aqui. Toda chamada tem
// timeout (um Redmine travado não pendura o seed nem o job). `api` é o caminho
// JSON com Basic auth admin; `redmineFetch` devolve a Response crua para quem
// precisa de outro header ou do corpo binário. Credenciais nunca vão para log
// nem para mensagem de erro.
//
// Ambiente (defaults combinam com docker/docker-compose.yml):
//   REDMINE_URL (http://localhost:3080), REDMINE_ADMIN_USER (admin),
//   REDMINE_ADMIN_PASSWORD (admin)

/** URL base do Redmine de teste, sem barra final. */
export const BASE = (process.env.REDMINE_URL ?? 'http://localhost:3080').replace(/\/+$/, '');
/** Login do admin usado no Basic auth. */
export const USER = process.env.REDMINE_ADMIN_USER ?? 'admin';
const PASS = process.env.REDMINE_ADMIN_PASSWORD ?? 'admin';
/** Header Authorization do admin (Basic). */
export const AUTH = 'Basic ' + Buffer.from(`${USER}:${PASS}`).toString('base64');

/** Timeout default (ms) de uma chamada REST. */
const DEFAULT_TIMEOUT_MS = 30000;

/** Pausa por `ms` milissegundos. */
export function sleep(/** @type {number} */ ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * `fetch` em BASE + path com timeout; o chamador lê o corpo (texto ou bytes).
 * Estouro do prazo vira erro com método, caminho e prazo.
 * @param {string} path
 * @param {RequestInit} [init]
 * @param {number} [timeoutMs]
 * @returns {Promise<Response>}
 */
export async function redmineFetch(path, init = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  try {
    return await fetch(BASE + path, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new Error(`${init.method ?? 'GET'} ${path}: sem resposta em ${timeoutMs}ms`);
    }
    throw err;
  }
}

/**
 * Chama a REST com Basic auth admin e corpo JSON. Corpo vazio vira `json` null;
 * corpo não-JSON também, se o status for de erro (o chamador decide pelo status).
 * Em 2xx, corpo não-JSON é erro: a resposta veio de outro lugar (proxy, página).
 * @param {string} method
 * @param {string} path
 * @param {unknown} [body]
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<{ status: number, ok: boolean, json: any, text: string }>}
 */
export async function api(method, path, body, opts = {}) {
  const init = {
    method,
    headers: { Authorization: AUTH, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
  const res = await redmineFetch(path, init, opts.timeoutMs);
  const text = await res.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      if (res.ok) {
        throw new Error(`${method} ${path}: resposta ${res.status} não é JSON — ${text.slice(0, 300)}`);
      }
    }
  }
  return { status: res.status, ok: res.ok, json, text };
}
