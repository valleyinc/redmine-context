// @ts-check
//
// redmine-api.mjs — cliente HTTP único dos scripts (#343): seed, E2E e gravação
// de fixtures chamam a REST do Redmine de teste por aqui. Toda chamada tem
// timeout, que vale também para a leitura do corpo (um Redmine travado não
// pendura o seed nem o job). `api` é o caminho JSON com Basic auth admin;
// `redmineFetch` devolve o corpo já lido (texto ou bytes) para quem precisa de
// outro header. O Basic auth não sai do módulo: quem precisa pede `admin: true`.
//
// Ambiente (defaults combinam com docker/docker-compose.yml):
//   REDMINE_URL (http://localhost:3080), REDMINE_ADMIN_USER (admin),
//   REDMINE_ADMIN_PASSWORD (admin)

/** @typedef {any} Json corpo JSON cru do Redmine, sem esquema */

/** URL base do Redmine de teste, sem barra final. */
export const BASE = (process.env.REDMINE_URL ?? 'http://localhost:3080').replace(/\/+$/, '');
/** Login do admin usado no Basic auth. */
export const USER = process.env.REDMINE_ADMIN_USER ?? 'admin';
const PASS = process.env.REDMINE_ADMIN_PASSWORD ?? 'admin';
const AUTH = 'Basic ' + Buffer.from(`${USER}:${PASS}`).toString('base64');

/** Timeout default (ms) de uma chamada REST. */
const DEFAULT_TIMEOUT_MS = 30000;

/** Pausa por `ms` milissegundos. */
export function sleep(/** @type {number} */ ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Requisição em BASE + path com o corpo já lido, tudo sob o mesmo timeout.
 * Estouro do prazo (na resposta ou no corpo) vira erro com método, caminho e prazo.
 * @param {string} path
 * @param {{ method?: string, headers?: Record<string, string>, body?: string | Buffer | undefined, admin?: boolean, binary?: boolean, timeoutMs?: number | undefined }} [opts]
 *   admin: acrescenta o Basic auth do admin; binary: lê o corpo como bytes em vez de texto
 * @returns {Promise<{ status: number, statusText: string, ok: boolean, text?: string, bytes?: Buffer }>}
 */
export async function redmineFetch(path, opts = {}) {
  const method = opts.method ?? 'GET';
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const headers = opts.admin ? { ...opts.headers, Authorization: AUTH } : opts.headers;
  /** @type {RequestInit} */
  const init = { method, signal: AbortSignal.timeout(timeoutMs) };
  if (headers !== undefined) {
    init.headers = headers;
  }
  if (opts.body !== undefined) {
    init.body = opts.body;
  }
  try {
    const res = await fetch(BASE + path, init);
    const got = { status: res.status, statusText: res.statusText, ok: res.ok };
    if (opts.binary) {
      return { ...got, bytes: Buffer.from(await res.arrayBuffer()) };
    }
    return { ...got, text: await res.text() };
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new Error(`${method} ${path}: sem resposta em ${timeoutMs}ms`);
    }
    throw err;
  }
}

/**
 * Chama a REST com Basic auth admin e corpo JSON. Corpo vazio (ou só espaço) vira `json` null;
 * corpo não-JSON também, se o status for de erro (o chamador decide pelo status).
 * Em 2xx, corpo não-JSON é erro: a resposta veio de outro lugar (proxy, página).
 * @param {string} method
 * @param {string} path
 * @param {unknown} [body]
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<{ status: number, ok: boolean, json: Json, text: string }>}
 */
export async function api(method, path, body, opts = {}) {
  const request = {
    method,
    admin: true,
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    timeoutMs: opts.timeoutMs,
  };
  const got = await redmineFetch(path, request);
  const text = got.text ?? '';
  /** @type {Json} */
  let json = null;
  if (text.trim()) {
    try {
      json = JSON.parse(text);
    } catch {
      if (got.ok) {
        throw new Error(`${method} ${path}: resposta ${got.status} não é JSON — ${text.slice(0, 300)}`);
      }
    }
  }
  return { status: got.status, ok: got.ok, json, text };
}
