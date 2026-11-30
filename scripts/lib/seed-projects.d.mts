// Tipos das exports de seed-projects.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
type ProjectIdentifier = 'rc-fixtures' | 'rc-fixtures-2';
type Names = [string, string, ...string[]]; // >= 2 nomes por coleção

export const PROJECT_FIXTURES: Record<ProjectIdentifier, { name: string; versions: Names; categories: Names }>;
export function ensureProjectFixtures(): Promise<Record<ProjectIdentifier, { id: number; versions: Record<string, number>; categories: Record<string, number> }>>;
export function assertProjectFixtures(): Promise<void>;
