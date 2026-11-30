// Tipos das exports de seed-users.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
export function ensureSeedUsers(project: string, issueId: number): Promise<Record<string, number>>;
export function assertSeedUsers(project: string, ids: Record<string, number>): Promise<void>;
