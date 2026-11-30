/**
 * Cliente HTTP único do Redmine nos scripts (#343): seed, e2e e gravação de
 * fixtures chamam a REST por aqui. Sem rede: `fetch` global é um dublê.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE, USER, api, redmineFetch, sleep } from '../../scripts/lib/redmine-api.mjs';

let fetchMock: ReturnType<typeof vi.fn>;

/** Responde sempre com `status`/`body` e guarda a chamada em `fetchMock.mock.calls`. */
function replyWith(status: number, body: string | null) {
  fetchMock = vi.fn(async () => new Response(body, { status }));
  vi.stubGlobal('fetch', fetchMock);
}

function lastInit(): RequestInit {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return init;
}

beforeEach(() => {
  replyWith(200, '{}');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('BASE e USER', () => {
  it('defaults do compose de teste, sem barra final', () => {
    expect(BASE).toBe('http://localhost:3080');
    expect(USER).toBe('admin');
  });
});

describe('api', () => {
  it('manda Basic auth admin, corpo JSON e devolve o JSON parseado', async () => {
    replyWith(201, JSON.stringify({ issue: { id: 1 } }));

    const result = await api('POST', '/issues.json', { issue: { subject: 's' } });

    expect(result).toEqual({ status: 201, ok: true, json: { issue: { id: 1 } }, text: '{"issue":{"id":1}}' });
    const [url] = fetchMock.mock.calls[0] as [string];
    expect(url).toBe('http://localhost:3080/issues.json');
    const init = lastInit();
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Basic ' + Buffer.from('admin:admin').toString('base64'),
    );
    expect(init.body).toBe('{"issue":{"subject":"s"}}');
  });

  it('sem corpo: não manda body e resposta vazia (204) vira json null', async () => {
    replyWith(204, null);

    const result = await api('PUT', '/issues/1.json');

    expect(result).toEqual({ status: 204, ok: true, json: null, text: '' });
    expect(lastInit().body).toBeUndefined();
  });

  it('status de erro com corpo que não é JSON: json null e texto preservado (o chamador decide pelo status)', async () => {
    replyWith(422, 'não é json');

    await expect(api('GET', '/x')).resolves.toEqual({ status: 422, ok: false, json: null, text: 'não é json' });
  });

  it('2xx com corpo que não é JSON: erro claro com método, caminho, status e trecho do corpo', async () => {
    replyWith(200, '<html>proxy</html>');

    await expect(api('GET', '/issues.json')).rejects.toThrow(
      'GET /issues.json: resposta 200 não é JSON — <html>proxy</html>',
    );
  });

  it('erro de JSON corta o corpo longo', async () => {
    replyWith(200, 'x'.repeat(5000));

    const err = await api('GET', '/y').catch((e: Error) => e);

    expect((err as Error).message.length).toBeLessThan(400);
  });

  it('toda chamada leva um AbortSignal de timeout', async () => {
    await api('GET', '/users/current.json');

    expect(lastInit().signal).toBeInstanceOf(AbortSignal);
  });
});

describe('redmineFetch', () => {
  it('devolve a Response crua (o chamador lê texto ou bytes) com os headers que ele passou', async () => {
    replyWith(200, 'bytes');

    const res = await redmineFetch('/attachments/download/1/a.txt', { headers: { 'X-Redmine-API-Key': 'k' } });

    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('bytes');
    const init = lastInit();
    expect(init.headers).toEqual({ 'X-Redmine-API-Key': 'k' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('timeout: erro claro com método, caminho e prazo, sem credencial', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    })));

    const err = await redmineFetch('/lento.json', { method: 'POST' }, 20).catch((e: Error) => e);

    expect((err as Error).message).toBe('POST /lento.json: sem resposta em 20ms');
    expect((err as Error).message).not.toMatch(/admin|Basic/);
  });

  it('outros erros de rede passam adiante sem troca', async () => {
    const refused = new TypeError('fetch failed');
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw refused;
    }));

    await expect(redmineFetch('/x')).rejects.toBe(refused);
  });

  it('api propaga o timeout pelo opts.timeoutMs', async () => {
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
    })));

    await expect(api('GET', '/lento.json', undefined, { timeoutMs: 20 })).rejects.toThrow(
      'GET /lento.json: sem resposta em 20ms',
    );
  });
});

describe('sleep', () => {
  it('resolve depois do prazo', async () => {
    vi.useFakeTimers();
    let done = false;
    const pending = sleep(1000).then(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(done).toBe(true);
  });
});
