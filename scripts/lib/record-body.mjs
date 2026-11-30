// @ts-check
//
// record-body.mjs — corpo de cada interação gravada pelo record-fixtures.mjs (#260).
//
// Segredos nunca entram no arquivo (ADR-003): `redact` troca o valor de todo campo
// de segredo por "[REDACTED]" e a URL base real pelo placeholder canônico. O corpo
// é montado pelo tipo da requisição; corpo inválido falha nomeando URL, caso e quem
// chamou, sem copiar o corpo para a mensagem.
//
// Dados pessoais (D10, #261): mail/login/api_key e as datas de sessão saem do
// arquivo, e todo `user`/`group` vira `{id, name}` — de /users/:id (que traz
// firstname/lastname, sem `name`) e das memberships. Datas que o Redmine carimba
// na subida do stack viram uma linha do tempo fixa indexada pelo `id` do objeto:
// os ids de uma base recém-seedada são sempre os mesmos e crescem com a criação,
// então a ordem dos journals se mantém e duas regravações dão o mesmo arquivo. Uma
// ordenação dos carimbos reais não serviria: o seed inteiro cabe em 1–2 s e os
// empates mudam de uma subida para outra. No mesmo objeto, updated_on fica 1 min
// depois de created_on e closed_on 2 min depois (#344): a distinção vale dentro do
// objeto; entre objetos, o updated_on do id N coincide com o created_on do id N+1.
//
// Limites conhecidos: só `user`/`group` são reconstruídos como `{id, name}` (lista
// branca); em qualquer outra chave só some o que está em PERSONAL_KEYS. Datas dentro
// de `journals.details` (old_value/new_value) não são fixadas — o seed não troca
// datas hoje; se passar a trocar, a regra precisa cobri-las.

/** Placeholder estável que substitui a URL base real nas fixtures versionadas. */
export const CANONICAL_BASE = 'https://redmine.example';
const REDACTED = '[REDACTED]';
/** @typedef {any} Json corpo JSON cru do Redmine, sem esquema */
/** Nomes de campo cujo VALOR é redigido (palavra inteira entre `_` ou nas pontas). */
const SECRET_KEY = /(^|_)(api_?key|token|password|passwd|authorization|secret)($|_)/i;
/** Campos de dado pessoal que não entram no arquivo (comparados em minúsculas). @type {Record<string, boolean>} */
const PERSONAL_KEYS = { mail: true, login: true, api_key: true, last_login_on: true, passwd_changed_on: true };
/** Quem vira só `{id, name}`. @type {Record<string, boolean>} */
const PERSON_KEYS = { user: true, group: true };
/**
 * Carimbos da subida do stack → minutos depois da criação do objeto. start_date é o
 * dia da criação (padrão do Redmine, o seed não o fixa) e continua só data (AAAA-MM-DD).
 * @type {Record<string, number>}
 */
const VOLATILE_DATES = { created_on: 0, updated_on: 1, closed_on: 2, start_date: 0 };
/** Início da linha do tempo fixa: o objeto de id N nasce em 2026-01-01 + N minutos (id ≥ 1440 vira outro dia). */
const TIMELINE_START = Date.UTC(2026, 0, 1);
const MINUTE = 60_000;

/**
 * Redige segredos, tira dados pessoais, fixa as datas voláteis e reescreve a URL base real.
 * @param {unknown} value
 * @param {string} base URL base real, sem barra final
 * @returns {unknown}
 */
export function redact(value, base) {
  if (typeof value === 'string') {
    return value.split(base).join(CANONICAL_BASE);
  }
  if (Array.isArray(value)) {
    return value.map((item) => redact(item, base));
  }
  if (value !== null && typeof value === 'object') {
    const record = /** @type {Record<string, Json>} */ (value);
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const key in record) {
      const field = record[key];
      // `=== true` e `typeof` evitam casar membros do protótipo (`constructor`, `toString`).
      if (PERSONAL_KEYS[key.toLowerCase()] === true) {
        continue;
      }
      if (PERSON_KEYS[key] === true && field !== null && typeof field === 'object' && !Array.isArray(field)) {
        const fullName = [field.firstname, field.lastname].filter(Boolean).join(' ');
        out[key] = { id: field.id, name: field.name ?? fullName };
      } else if (typeof VOLATILE_DATES[key] === 'number' && typeof field === 'string') {
        const instant = new Date(TIMELINE_START + ((record.id ?? 0) + VOLATILE_DATES[key]) * MINUTE).toISOString();
        out[key] = key === 'start_date' ? instant.slice(0, 10) : instant.replace('.000Z', 'Z');
      } else {
        out[key] = SECRET_KEY.test(key) ? REDACTED : redact(field, base);
      }
    }
    return out;
  }
  return value;
}

/**
 * Corpo gravado: JSON redigido (vazio → null) ou bytes em base64.
 * @param {{ case: string, as: string, kind: 'json' | 'binary' }} request
 * @param {string} url caminho com query, só para a mensagem de erro
 * @param {{ text?: string, bytes?: Buffer }} got
 * @param {string} base URL base real
 * @returns {{ bodyKind: 'json' | 'base64', body: unknown }}
 */
export function recordedBody(request, url, got, base) {
  const where = `GET ${url} (${request.case}, como ${request.as})`;
  if (request.kind === 'binary') {
    if (!got.bytes) {
      throw new Error(`${where}: resposta binária sem bytes`);
    }
    return { bodyKind: 'base64', body: got.bytes.toString('base64') };
  }
  if (!got.text) {
    return { bodyKind: 'json', body: null };
  }
  let parsed;
  try {
    parsed = JSON.parse(got.text);
  } catch {
    throw new Error(`${where}: corpo não é JSON`);
  }
  return { bodyKind: 'json', body: redact(parsed, base) };
}
