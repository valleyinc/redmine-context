// Tipos das exports de seed-changes.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
export function ensureStateChanges(projectId: string): Promise<void>;
export function assertStateChanges(projectId: string): Promise<void>;
