/**
 * Variantes 4.x/5.x SINTÉTICAS (#262): derivadas da gravação 6.x por
 * scripts/lib/synthetic-variants.mjs e versionadas em arquivo separado. Toda
 * interação sintética leva o rótulo `synthetic`; a gravação real nunca o tem.
 * Cobrem os riscos do PLANO: memberships 403 no 4.x, anexo sem `digest` e
 * payload sem os campos que só versões novas trazem. Sem rede.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { serializedVariants, syntheticVariants } from '../../scripts/lib/synthetic-variants.mjs';

/** Lê um JSON de tests/fixtures/redmine-e2e/. */
function fixturePath(name: string) {
  return fileURLToPath(new URL(`../fixtures/redmine-e2e/${name}`, import.meta.url));
}

function fixtureFile(name: string) {
  const path = fileURLToPath(new URL(`../fixtures/redmine-e2e/${name}`, import.meta.url));
  return JSON.parse(readFileSync(path, 'utf8'));
}

const REAL = fixtureFile('interactions.json');
const SYNTHETIC = fixtureFile('interactions.synthetic.json');

/** Gravação 6.x mínima, no formato do record-fixtures.mjs (#260/#261). */
function recording6x() {
  const issue = {
    id: 1,
    status: { id: 1, name: 'New', is_closed: false },
    subject: 'RC Fixture: issue base 1',
    description: 'corpo da issue',
    updated_on: '2026-01-01T00:01:00Z',
    total_spent_hours: 0,
    attachments: [{ id: 1, filename: 'fixture-note.txt', digest: 'abc123', thumbnail_url: 'x' }],
    journals: [
      { id: 1, notes: 'nota', updated_on: '2026-01-01T00:01:00Z', updated_by: { id: 1, name: 'Admin' }, details: [] },
    ],
  };
  const listed = { id: 1, status: { id: 1, name: 'New', is_closed: false }, total_estimated_hours: 0, spent_hours: 0, total_spent_hours: 0 };
  const memberships = { memberships: [{ id: 1, user: { id: 5, name: 'Ana Seed' } }], total_count: 1 };
  return {
    schemaVersion: '1.0',
    recordedWith: 'scripts/record-fixtures.mjs',
    note: 'gravação',
    baseUrl: 'https://redmine.example',
    baseIssueIds: [1],
    attachment: { issueId: 1, attachmentId: 1, filename: 'fixture-note.txt', downloadPath: '/attachments/download/1/fixture-note.txt' },
    interactions: [
      { case: 'detalhe da issue base 1', method: 'GET', path: '/issues/1.json', query: {}, status: 200, statusText: 'OK', bodyKind: 'json', body: { issue } },
      { case: 'memberships do 1º projeto', method: 'GET', path: '/projects/rc-fixtures/memberships.json', query: { offset: '0', limit: '100' }, status: 200, statusText: 'OK', bodyKind: 'json', body: memberships },
      { case: 'enumeração de status', method: 'GET', path: '/issue_statuses.json', query: {}, status: 200, statusText: 'OK', bodyKind: 'json', body: { issue_statuses: [{ id: 1, name: 'New', is_closed: false, description: null }] } },
      { case: 'enumeração de trackers', method: 'GET', path: '/trackers.json', query: {}, status: 200, statusText: 'OK', bodyKind: 'json', body: { trackers: [{ id: 1, name: 'Bug', description: null, enabled_standard_fields: ['due_date'] }] } },
      { case: 'enumeração de prioridades', method: 'GET', path: '/enumerations/issue_priorities.json', query: {}, status: 200, statusText: 'OK', bodyKind: 'json', body: { issue_priorities: [{ id: 2, name: 'Normal', is_default: true, active: true }] } },
      { case: 'versões do 1º projeto', method: 'GET', path: '/projects/rc-fixtures/versions.json', query: {}, status: 200, statusText: 'OK', bodyKind: 'json', body: { versions: [{ id: 1, name: 'v1', wiki_page_title: null, estimated_hours: 0, spent_hours: 0 }] } },
      { case: 'custom fields com admin', method: 'GET', path: '/custom_fields.json', query: {}, status: 200, statusText: 'OK', bodyKind: 'json', body: { custom_fields: [{ id: 1, name: 'Severidade', description: null, editable: true, visible: true }] } },
      { case: 'anexo avulso', method: 'GET', path: '/attachments/1.json', query: {}, status: 200, statusText: 'OK', bodyKind: 'json', body: { attachment: { id: 1, filename: 'fixture-note.txt', digest: 'abc123' } } },
      { case: 'assuntos das issues base numa chamada', method: 'GET', path: '/issues.json', query: { issue_id: '1' }, status: 200, statusText: 'OK', bodyKind: 'json', body: { issues: [listed] } },
    ],
  };
}

/** Interações de uma versão sintética, por rótulo `case`. */
type SyntheticInteraction = ReturnType<typeof syntheticVariants>['interactions'][number];

function byCase(fixture: ReturnType<typeof syntheticVariants>, version: string) {
  const out: Record<string, SyntheticInteraction> = {};
  for (const interaction of fixture.interactions) {
    if (interaction.synthetic === version) {
      out[interaction.case] = interaction;
    }
  }
  return out;
}

describe('rótulo synthetic', () => {
  it('toda interação gerada leva synthetic 4.x ou 5.x, e as duas versões aparecem', () => {
    const seen: Record<string, number> = {};
    for (const interaction of syntheticVariants(recording6x()).interactions) {
      expect(['4.x', '5.x']).toContain(interaction.synthetic);
      seen[interaction.synthetic] = (seen[interaction.synthetic] ?? 0) + 1;
    }
    expect(seen['4.x']).toBeGreaterThan(0);
    expect(seen['5.x']).toBeGreaterThan(0);
  });

  it('o arquivo sintético versionado rotula TODA interação e não se diz gravação', () => {
    expect(SYNTHETIC.interactions.length).toBeGreaterThan(0);
    for (const interaction of SYNTHETIC.interactions) {
      expect(['4.x', '5.x']).toContain(interaction.synthetic);
    }
    expect(SYNTHETIC.synthetic).toBe(true);
    expect(SYNTHETIC.recordedWith).toBeUndefined();
    expect(SYNTHETIC.derivedFrom).toBe('tests/fixtures/redmine-e2e/interactions.json');
    expect(SYNTHETIC.note).toMatch(/SINTÉTIC/);
  });

  it('a gravação real não tem synthetic em nenhum nível', () => {
    expect(JSON.stringify(REAL)).not.toMatch(/"synthetic"/);
  });

  it('o arquivo sintético versionado é, byte a byte, o que o gerador produz da gravação real', () => {
    // O checkout do Windows pode trocar LF por CRLF; o resto (indentação, ordem, newline final) é comparado.
    const onDisk = readFileSync(fixturePath('interactions.synthetic.json'), 'utf8').replace(/\r\n/g, '\n');
    expect(onDisk).toBe(serializedVariants(REAL));
  });

  it('cada rótulo case aparece uma vez só por versão, inclusive com memberships gravadas', () => {
    for (const version of ['4.x', '5.x']) {
      const seen: Record<string, number> = {};
      for (const interaction of syntheticVariants(recording6x()).interactions) {
        if (interaction.synthetic === version) {
          seen[interaction.case] = (seen[interaction.case] ?? 0) + 1;
        }
      }
      for (const label in seen) {
        expect([version, label, seen[label]]).toEqual([version, label, 1]);
      }
    }
    const v4 = byCase(syntheticVariants(recording6x()), '4.x');
    expect([v4['memberships do 1º projeto'].status, v4['memberships do 2º projeto'].status]).toEqual([403, 403]);
  });
});

describe('remoção só no objeto certo', () => {
  it('a issue mantém description e updated_on em 4.x e 5.x (só os do journal e do tracker saem)', () => {
    const variants = syntheticVariants(recording6x());
    for (const version of ['4.x', '5.x']) {
      const issue = byCase(variants, version)['detalhe da issue base 1'].body.issue;
      expect([version, issue.description, issue.updated_on]).toEqual([version, 'corpo da issue', '2026-01-01T00:01:00Z']);
      expect(issue.journals[0].updated_on).toBeUndefined();
    }
  });

  it('anexo avulso (/attachments/:id) também perde o digest', () => {
    const variants = syntheticVariants(recording6x());
    for (const version of ['4.x', '5.x']) {
      expect(byCase(variants, version)['anexo avulso'].body.attachment).toEqual({ id: 1, filename: 'fixture-note.txt' });
    }
  });
});

describe('riscos do PLANO', () => {
  it('memberships dão 403 sem corpo no 4.x para os projetos da allowlist, mesmo fora da gravação', () => {
    const v4 = byCase(syntheticVariants(recording6x()), '4.x');
    for (const label of ['memberships do 1º projeto', 'memberships do 2º projeto']) {
      expect(v4[label]).toMatchObject({ status: 403, statusText: 'Forbidden', bodyKind: 'json', body: null });
      expect(v4[label].query).toEqual({ offset: '0', limit: '100' });
    }
    expect(v4['memberships do 2º projeto'].path).toBe('/projects/rc-fixtures-2/memberships.json');
  });

  it('no 5.x as memberships gravadas seguem 200', () => {
    const v5 = byCase(syntheticVariants(recording6x()), '5.x');
    expect(v5['memberships do 1º projeto']).toMatchObject({ status: 200, body: { total_count: 1 } });
    expect(v5['memberships do 2º projeto']).toBeUndefined();
  });

  it('anexo sem digest nas duas versões', () => {
    const variants = syntheticVariants(recording6x());
    for (const version of ['4.x', '5.x']) {
      const attachment = byCase(variants, version)['detalhe da issue base 1'].body.issue.attachments[0];
      expect(attachment).toEqual({ id: 1, filename: 'fixture-note.txt', thumbnail_url: 'x' });
    }
  });

  it('5.x perde só o que entrou depois do 5.0', () => {
    const v5 = byCase(syntheticVariants(recording6x()), '5.x');
    expect(v5['detalhe da issue base 1'].body.issue.journals[0]).toEqual({ id: 1, notes: 'nota', details: [] });
    expect(v5['detalhe da issue base 1'].body.issue.status.is_closed).toBe(false);
    expect(v5['enumeração de status'].body.issue_statuses[0]).toEqual({ id: 1, name: 'New', is_closed: false });
    expect(v5['custom fields com admin'].body.custom_fields[0]).toEqual({ id: 1, name: 'Severidade', visible: true });
    expect(v5['enumeração de trackers'].body.trackers[0].enabled_standard_fields).toEqual(['due_date']);
    expect(v5['enumeração de prioridades'].body.issue_priorities[0].active).toBe(true);
    expect(v5['assuntos das issues base numa chamada'].body.issues[0].total_spent_hours).toBe(0);
  });

  it('4.x perde também o que entrou no 4.1 e no 5.0', () => {
    const v4 = byCase(syntheticVariants(recording6x()), '4.x');
    expect(v4['detalhe da issue base 1'].body.issue.status).toEqual({ id: 1, name: 'New' });
    expect(v4['detalhe da issue base 1'].body.issue.total_spent_hours).toBe(0);
    expect(v4['enumeração de trackers'].body.trackers[0]).toEqual({ id: 1, name: 'Bug' });
    expect(v4['enumeração de prioridades'].body.issue_priorities[0]).toEqual({ id: 2, name: 'Normal', is_default: true });
    expect(v4['versões do 1º projeto'].body.versions[0]).toEqual({ id: 1, name: 'v1' });
    expect(v4['assuntos das issues base numa chamada'].body.issues[0]).toEqual({ id: 1, status: { id: 1, name: 'New' } });
  });
});

describe('derivação', () => {
  it('mantém o case de origem e o resto da interação', () => {
    const v5 = byCase(syntheticVariants(recording6x()), '5.x');
    expect(v5['versões do 1º projeto']).toMatchObject({
      case: 'versões do 1º projeto', method: 'GET', path: '/projects/rc-fixtures/versions.json', status: 200, statusText: 'OK',
    });
  });

  it('não muda a gravação de origem e é determinística', () => {
    const source = recording6x();
    const first = syntheticVariants(source);
    expect(source).toEqual(recording6x());
    expect(syntheticVariants(source)).toEqual(first);
  });

  it('copia baseUrl, ids e anexo da origem e troca recordedWith por generatedWith', () => {
    const fixture = syntheticVariants(recording6x());
    expect(fixture).toMatchObject({
      schemaVersion: '1.0',
      synthetic: true,
      generatedWith: 'scripts/synthetic-fixtures.mjs',
      baseUrl: 'https://redmine.example',
      baseIssueIds: [1],
      attachment: { downloadPath: '/attachments/download/1/fixture-note.txt' },
    });
    expect(fixture).not.toHaveProperty('recordedWith');
  });

  it('interação de corpo binário passa intacta, só com o rótulo', () => {
    const source = recording6x();
    source.interactions.push({ case: 'download', method: 'GET', path: '/a', query: {}, status: 200, statusText: 'OK', bodyKind: 'base64', body: 'QQ==' } as never);
    const v4 = byCase(syntheticVariants(source), '4.x');
    expect(v4.download).toMatchObject({ bodyKind: 'base64', body: 'QQ==', synthetic: '4.x' });
  });
});
