// Tipos das exports de record-body.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
export const CANONICAL_BASE: 'https://redmine.example';
export function redact(value: unknown, base: string): unknown;
export function recordedBody(
  request: { case: string; as: string; kind: 'json' | 'binary' },
  url: string,
  got: { text?: string; bytes?: Buffer },
  base: string,
): { bodyKind: 'json' | 'base64'; body: unknown };
