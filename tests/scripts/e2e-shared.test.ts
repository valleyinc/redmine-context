/**
 * Helpers do E2E (#257, #343): REST com `fetch` dublê, `run` com `node -e` real
 * e a CLI trocada por um `node -e` que ecoa argv e a api_key recebida.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as childProcess from 'node:child_process';
import {
  ATTACH_FILENAME,
  BASE,
  CLI,
  SUBJECTS,
  api,
  createE2E,
  expectationsFor,
  fail,
  run,
  sleep,
} from '../../scripts/lib/e2e-shared.mjs';

vi.mock('node:child_process', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:child_process')>();
  return { ...actual, spawn: vi.fn(actual.spawn) };
});

/** Respostas do dublê por caminho; o que não estiver aqui vira 404. */
let responses: Record<string, { status: number; body: string }>;
let calls: string[];

beforeEach(() => {
  responses = {};
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    calls.push(url);
    const response = responses[url.slice(BASE.length)] ?? { status: 404, body: '' };
    return new Response(response.body || null, { status: response.status });
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('reexportações do cliente HTTP único', () => {
  it('api e sleep vêm do redmine-api; BASE default do compose', async () => {
    responses['/users/current.json'] = { status: 200, body: '{"user":{"id":1}}' };

    await expect(api('GET', '/users/current.json')).resolves.toMatchObject({ status: 200, json: { user: { id: 1 } } });
    expect(BASE).toBe('http://localhost:3080');
    await expect(sleep(1)).resolves.toBeUndefined();
  });
});

describe('run', () => {
  it('exit 0: devolve stdout e stderr', async () => {
    const got = await run(process.execPath, ['-e', 'process.stdout.write("out"); process.stderr.write("err")']);

    expect(got).toEqual({ code: 0, stdout: 'out', stderr: 'err' });
  });

  it('exit != 0: resolve com o code (não rejeita) e repassa a env extra', async () => {
    const got = await run(process.execPath, ['-e', 'process.stdout.write(process.env.RC_X); process.exit(3)'], {
      env: { RC_X: 'valor' },
    });

    expect(got).toMatchObject({ code: 3, stdout: 'valor' });
  });

  it('timeout: mata o processo e resolve com 124 e marcador no stderr', async () => {
    const got = await run(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { timeoutMs: 100 });

    expect(got.code).toBe(124);
    expect(got.stderr).toMatch(/\[timeout após 100ms — processo morto \(SIGKILL\)\]/);
  });

  it('mirror: espelha o stderr do filho no stderr do processo', async () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    await run(process.execPath, ['-e', 'process.stderr.write("espelho")'], { mirror: true });

    expect(String(write.mock.calls[0]?.[0])).toBe('espelho');
  });

  it('comando inexistente: rejeita com o erro do spawn', async () => {
    await expect(run('rc-comando-que-nao-existe', [])).rejects.toThrow(/ENOENT/);
  });
});

describe('fail', () => {
  it('lança Error com a mensagem', () => {
    expect(() => fail('passo quebrou')).toThrow('passo quebrou');
  });
});

describe('expectationsFor', () => {
  it('monta as strings esperadas por issue, com relações cruzadas pelos ids', () => {
    const expected = expectationsFor([10, 11, 12]);

    expect(expected[10]).toEqual(expect.arrayContaining([ATTACH_FILENAME, 'issue #11', 'issue #12', 'Alta']));
    expect(expected[11]).toEqual(expect.arrayContaining(['Média', 'relates']));
    expect(expected[12]).toEqual(expect.arrayContaining(['Baixa', 'Issue Pai', 'issue #10']));
  });
});

describe('fetchAdminApiKey', () => {
  it('lê a api_key do /users/current.json e loga só o tamanho', async () => {
    responses['/users/current.json'] = { status: 200, body: JSON.stringify({ user: { api_key: 'segredo123' } }) };
    const log = vi.fn();

    await expect(createE2E({ log }).fetchAdminApiKey()).resolves.toBe('segredo123');
    expect(log).toHaveBeenCalledWith('api_key do admin obtida (len 10)');
    expect(JSON.stringify(log.mock.calls)).not.toContain('segredo123');
  });

  it('status != 200 ou sem api_key: falha citando o status', async () => {
    const { fetchAdminApiKey } = createE2E({ log: vi.fn() });

    await expect(fetchAdminApiKey()).rejects.toThrow(/api_key do admin \(status 404\)/);

    responses['/users/current.json'] = { status: 200, body: JSON.stringify({ user: { api_key: '' } }) };
    await expect(fetchAdminApiKey()).rejects.toThrow(/status 200/);
  });
});

describe('resolveIds', () => {
  const ISSUES = '/issues.json?project_id=rc-fixtures&status_id=*&limit=100';

  it('devolve os ids das fixtures na ordem base 1..3', async () => {
    const issues = [
      { id: 30, subject: SUBJECTS[2] },
      { id: 10, subject: SUBJECTS[0] },
      { id: 99, subject: 'outra' },
      { id: 20, subject: SUBJECTS[1] },
    ];
    responses[ISSUES] = { status: 200, body: JSON.stringify({ issues }) };

    await expect(createE2E({ log: vi.fn() }).resolveIds()).resolves.toEqual([10, 20, 30]);
  });

  it('GET falha: cita o status', async () => {
    responses[ISSUES] = { status: 500, body: 'boom' };

    await expect(createE2E({ log: vi.fn() }).resolveIds()).rejects.toThrow(/GET issues falhou: status 500/);
  });

  it('fixture ausente: cita o subject', async () => {
    responses[ISSUES] = { status: 200, body: JSON.stringify({ issues: [{ id: 10, subject: SUBJECTS[0] }] }) };

    await expect(createE2E({ log: vi.fn() }).resolveIds()).rejects.toThrow(SUBJECTS[1]);
  });
});

describe('newestIssueIds', () => {
  it('lista pela mesma ordem do last --order created (sem filtro de projeto/status)', async () => {
    responses['/issues.json?sort=created_on:desc&limit=3'] = {
      status: 200,
      body: JSON.stringify({ issues: [{ id: 7 }, { id: 4 }, { id: 3 }] }),
    };

    await expect(createE2E({ log: vi.fn() }).newestIssueIds(3)).resolves.toEqual([7, 4, 3]);
    expect(calls).toHaveLength(1);
  });

  it('status != 200: falha citando o status', async () => {
    responses['/issues.json?sort=created_on:desc&limit=3'] = { status: 500, body: 'erro' };

    await expect(createE2E({ log: vi.fn() }).newestIssueIds(3)).rejects.toThrow(/status 500/);
  });
});

describe('cliIssue e cliLast', () => {
  /** Troca a CLI por um `node -e` que ecoa os argumentos e a env recebidos. */
  async function echoCli() {
    const { spawn: actual } = await vi.importActual<typeof childProcess>('node:child_process');
    const echo = 'process.stdout.write(JSON.stringify({ args: process.argv.slice(1), key: process.env.REDMINE_API_KEY, url: process.env.REDMINE_URL }))';
    vi.mocked(childProcess.spawn).mockImplementationOnce(((_cmd: string, args: string[], opts: childProcess.SpawnOptions) =>
      actual(process.execPath, ['-e', echo, '--', ...args], opts)) as typeof childProcess.spawn);
  }

  it('cliIssue: roda `issue <id>` contra BASE com a api_key na env', async () => {
    await echoCli();

    const got = await createE2E({ log: vi.fn() }).cliIssue(5, 'k1', ['--format', 'json']);

    expect(got.code).toBe(0);
    expect(JSON.parse(got.stdout)).toEqual({
      args: [CLI, 'issue', '5', '--url', BASE, '--insecure', '--format', 'json'],
      key: 'k1',
      url: BASE,
    });
  });

  it('cliLast: roda `last` com os argumentos extras', async () => {
    await echoCli();

    const got = await createE2E({ log: vi.fn() }).cliLast('k2', ['--order', 'created']);

    expect(JSON.parse(got.stdout)).toEqual({
      args: [CLI, 'last', '--url', BASE, '--insecure', '--order', 'created'],
      key: 'k2',
      url: BASE,
    });
  });
});

describe('grepAll', () => {
  it('todas presentes: loga OK e devolve as encontradas', () => {
    const log = vi.fn();

    expect(createE2E({ log }).grepAll('issue 1', 'abc def', ['abc', 'def'])).toEqual(['abc', 'def']);
    expect(log).toHaveBeenCalledWith('issue 1: OK — 2 strings de fixture presentes');
  });

  it('alguma ausente: despeja o bundle no stderr e falha listando as ausentes', () => {
    const write = vi.spyOn(process.stderr, 'write').mockReturnValue(true);

    expect(() => createE2E({ log: vi.fn() }).grepAll('issue 1', 'abc', ['abc', 'xyz'])).toThrow(
      'issue 1: strings ausentes no bundle: "xyz"',
    );
    expect(String(write.mock.calls[0]?.[0])).toContain('--- bundle de issue 1 ---');
  });
});
