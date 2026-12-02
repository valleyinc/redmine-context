/**
 * Corpo gravado pelo record-fixtures.mjs (#260): redação de segredos e do host
 * (ADR-003) e a montagem do corpo por tipo, que falha nomeando URL, caso e quem
 * chamou em vez de estourar sem contexto. Sem rede.
 *
 * #261: dados pessoais (D10) saem na gravação — usuário e membership ficam só
 * com `{id, name}` — e as datas que mudam a cada subida do stack viram uma linha
 * do tempo fixa. A varredura de PII olha CHAVES JSON (`"login":`), não texto
 * livre: uma nota que cite "login" não é dado pessoal.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { recordedBody, redact } from '../../scripts/lib/record-body.mjs';

const BASE = 'http://localhost:3084';
const json = { case: 'custom fields sem admin', as: 'nonAdmin', kind: 'json' } as const;
const binary = { case: 'download do anexo', as: 'admin', kind: 'binary' } as const;
const url = '/custom_fields.json';

describe('redact', () => {
  it('redige campos de segredo em qualquer nível e preserva o resto', () => {
    const value = { list: [{ token: 't', name: 'x' }], Authorization: 'Basic y', secret_word: 's' };

    expect(redact(value, BASE)).toEqual({
      list: [{ token: '[REDACTED]', name: 'x' }],
      Authorization: '[REDACTED]',
      secret_word: '[REDACTED]',
    });
  });

  it('não redige campo que só contém a palavra no meio (tokenizer, apikeyring)', () => {
    expect(redact({ tokenizer: 1, apikeyring: 2 }, BASE)).toEqual({ tokenizer: 1, apikeyring: 2 });
  });

  it('reescreve a URL base real para o placeholder canônico em qualquer string', () => {
    const value = { content_url: `${BASE}/attachments/download/3/a.txt`, n: 1, ok: true, none: null };

    expect(redact(value, BASE)).toEqual({
      content_url: 'https://redmine.example/attachments/download/3/a.txt',
      n: 1,
      ok: true,
      none: null,
    });
  });
});

describe('recordedBody', () => {
  it('JSON: corpo parseado e redigido', () => {
    const got = { text: JSON.stringify({ attachment: { token: 'k' } }) };

    expect(recordedBody(json, url, got, BASE)).toEqual({ bodyKind: 'json', body: { attachment: { token: '[REDACTED]' } } });
  });

  it('JSON: corpo vazio (403/404 do Redmine) vira null', () => {
    expect(recordedBody(json, url, { text: '' }, BASE)).toEqual({ bodyKind: 'json', body: null });
  });

  it('JSON: corpo que não é JSON falha com URL, caso e quem chamou, sem o corpo', () => {
    const got = { text: '<html>proxy error</html>' };

    expect(() => recordedBody(json, url, got, BASE)).toThrow(
      'GET /custom_fields.json (custom fields sem admin, como nonAdmin): corpo não é JSON',
    );
    expect(() => recordedBody(json, url, got, BASE)).not.toThrow(/proxy error/);
  });

  it('binário: bytes em base64, sem passar pelo JSON', () => {
    const got = { bytes: Buffer.from('olá') };

    expect(recordedBody(binary, '/a.txt', got, BASE)).toEqual({ bodyKind: 'base64', body: 'b2zDoQ==' });
  });

  it('binário sem bytes falha em vez de gravar a interação sem body', () => {
    expect(() => recordedBody(binary, '/a.txt', {}, BASE)).toThrow(
      'GET /a.txt (download do anexo, como admin): resposta binária sem bytes',
    );
  });
});

/** /users/:id como o Redmine devolve ao admin: sem `name`, com PII e datas de sessão. */
const rawUser = {
  user: {
    id: 5,
    login: 'seed-ana',
    admin: false,
    firstname: 'Ana',
    lastname: 'Seed',
    mail: 'seed-ana@example.com',
    created_on: '2026-11-27T20:44:36Z',
    updated_on: '2026-11-27T20:44:36Z',
    last_login_on: '2026-11-27T20:50:00Z',
    passwd_changed_on: '2026-11-27T20:44:36Z',
    twofa_scheme: null,
    api_key: 'a'.repeat(40),
    status: 1,
  },
};

const project = { id: 1, name: 'RC Fixtures' };
/** /projects/:id/memberships.json com usuário (com PII a mais), grupo e papel herdado. */
const rawMemberships = {
  memberships: [
    {
      id: 1,
      project,
      user: { id: 5, name: 'Ana Seed', login: 'seed-ana', mail: 'seed-ana@example.com' },
      roles: [{ id: 3, name: 'Manager' }],
    },
    { id: 3, project, group: { id: 8, name: 'seed-equipe' }, roles: [{ id: 3, name: 'Manager', inherited: true }] },
  ],
  total_count: 2,
};

/** Corpo gravado de uma resposta JSON sintética. */
function recorded(body: unknown) {
  return recordedBody(json, url, { text: JSON.stringify(body) }, BASE).body;
}

describe('dados pessoais (D10)', () => {
  it('remove mail, login, api_key, last_login_on e passwd_changed_on em qualquer nível', () => {
    const person = { id: 1, mail: 'x@y', login: 'x', api_key: 'k', last_login_on: 'd', passwd_changed_on: 'd', name: 'X' };

    expect(redact({ list: [person] }, BASE)).toEqual({ list: [{ id: 1, name: 'X' }] });
  });

  it('/users/:id grava só {id, name}, com o nome de exibição "nome sobrenome"', () => {
    expect(recorded(rawUser)).toEqual({ user: { id: 5, name: 'Ana Seed' } });
  });

  it('membership grava id, projeto, papéis e o usuário ou grupo só como {id, name}', () => {
    expect(recorded(rawMemberships)).toEqual({
      memberships: [
        { id: 1, project, user: { id: 5, name: 'Ana Seed' }, roles: [{ id: 3, name: 'Manager' }] },
        { id: 3, project, group: { id: 8, name: 'seed-equipe' }, roles: [{ id: 3, name: 'Manager', inherited: true }] },
      ],
      total_count: 2,
    });
  });

  it('user parcial não vira "undefined undefined": nome que falta fica vazio, nome vazio continua vazio', () => {
    const value = { a: { user: { id: 1 } }, b: { user: { id: 2, firstname: 'Ana' } }, c: { user: { id: 3, name: '' } } };

    expect(redact(value, BASE)).toEqual({
      a: { user: { id: 1, name: '' } },
      b: { user: { id: 2, name: 'Ana' } },
      c: { user: { id: 3, name: '' } },
    });
  });

  it('user em array ou escalar não é achatado: cada item segue a redação comum', () => {
    const value = { user: [{ id: 1, name: 'A', mail: 'a@b' }], group: 8 };

    expect(redact(value, BASE)).toEqual({ user: [{ id: 1, name: 'A' }], group: 8 });
  });

  it('chave pessoal em qualquer caixa sai; chave com nome de membro do protótipo fica', () => {
    const value = { Mail: 'a@b', LOGIN: 'x', constructor: 1, toString: 2, valueOf: 3 };

    expect(redact(value, BASE)).toEqual({ constructor: 1, toString: 2, valueOf: 3 });
  });
});

/** Issue com os carimbos de uma subida do stack e o start_date que o Redmine põe por padrão (o dia). */
function issue(createdOn: string, startDate: string, closedOn: string | null = null) {
  const stamps = { created_on: createdOn, updated_on: createdOn };
  return {
    id: 3,
    start_date: startDate,
    due_date: '2026-12-31',
    ...stamps,
    closed_on: closedOn,
    journals: [
      { id: 1, ...stamps },
      { id: 2, ...stamps },
    ],
  };
}

describe('datas voláteis', () => {
  it('created_on vira o minuto `id` de 2026-01-01, updated_on 1 min depois; start_date vira o dia fixo; o resto fica', () => {
    expect(redact(issue('2026-11-27T20:44:35Z', '2026-11-27'), BASE)).toEqual({
      id: 3,
      start_date: '2026-01-01',
      due_date: '2026-12-31',
      created_on: '2026-01-01T00:03:00Z',
      updated_on: '2026-01-01T00:04:00Z',
      closed_on: null,
      journals: [
        { id: 1, created_on: '2026-01-01T00:01:00Z', updated_on: '2026-01-01T00:02:00Z' },
        { id: 2, created_on: '2026-01-01T00:02:00Z', updated_on: '2026-01-01T00:03:00Z' },
      ],
    });
  });

  it('issue fechada: closed_on 2 min depois de created_on, depois de updated_on', () => {
    const closed = redact(issue('2026-11-27T20:44:35Z', '2026-11-27', '2026-11-27T20:44:35Z'), BASE);

    expect(closed).toMatchObject({
      created_on: '2026-01-01T00:03:00Z',
      updated_on: '2026-01-01T00:04:00Z',
      closed_on: '2026-01-01T00:05:00Z',
    });
  });

  it('start_date continua data sem hora, mesmo com id que passa do dia', () => {
    expect(redact({ id: 1500, start_date: '2026-11-27' }, BASE)).toEqual({ id: 1500, start_date: '2026-01-02' });
  });

  it('objeto sem id fica no início da linha do tempo', () => {
    expect(redact({ created_on: '2026-11-27T20:44:35Z' }, BASE)).toEqual({ created_on: '2026-01-01T00:00:00Z' });
  });

  it('é estável entre regravações: carimbos reais diferentes, mesmo arquivo', () => {
    const first = redact(issue('2026-11-27T20:44:35Z', '2026-11-27'), BASE);
    const second = redact(issue('2026-11-28T09:00:01Z', '2026-11-28'), BASE);

    expect(second).toEqual(first);
  });

  it('limite (#320): data em journals.details não é fixada, e o interactions.json versionado não tem nenhuma', () => {
    const detail = { property: 'attr', name: 'due_date', old_value: '2026-11-27', new_value: '2026-11-28' };
    const path = fileURLToPath(new URL('../fixtures/redmine-e2e/interactions.json', import.meta.url));

    expect(redact({ details: [detail] }, BASE)).toEqual({ details: [detail] });
    expect(JSON.stringify(detail)).toMatch(DETAIL_DATE);
    expect(readFileSync(path, 'utf8')).not.toMatch(DETAIL_DATE);
  });
});

/** Valor de alteração de journal que é data (`"new_value": "2026-11-28"`); só `old_value`/`new_value` têm essas chaves. */
const DETAIL_DATE = /"(old|new)_value"\s*:\s*"\d{4}-\d{2}-\d{2}/;

/** Chave JSON de dado pessoal (`"login":`), em qualquer caixa, fora de string escapada (`\"login\":`). */
const PII_KEY = /(?<!\\)"(mail|login|api_key|last_login_on|passwd_changed_on|firstname|lastname)"\s*:/i;

describe('varredura de PII', () => {
  it('o padrão pega chave JSON e ignora o texto livre', () => {
    expect(JSON.stringify(rawUser)).toMatch(PII_KEY);
    expect(JSON.stringify({ Mail: 'a@b' })).toMatch(PII_KEY);
    expect(JSON.stringify({ firstname: 'Ana' })).toMatch(PII_KEY);
    expect(JSON.stringify({ notes: 'falha de login: "login": ver mail', text: '{"mail": 1}' })).not.toMatch(PII_KEY);
  });

  it('nenhuma resposta de usuário ou membership gravada leva dado pessoal', () => {
    expect(JSON.stringify(recorded(rawUser))).not.toMatch(PII_KEY);
    expect(JSON.stringify(recorded(rawMemberships))).not.toMatch(PII_KEY);
  });

  it('o interactions.json versionado não leva dado pessoal', () => {
    const path = fileURLToPath(new URL('../fixtures/redmine-e2e/interactions.json', import.meta.url));

    expect(readFileSync(path, 'utf8')).not.toMatch(PII_KEY);
  });
});
