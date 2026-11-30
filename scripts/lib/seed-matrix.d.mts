// Tipos das exports de seed-matrix.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
export function assertSeedMatrix(): Promise<{ issues: number; journals: number; anexos: number; usuarios: number; versoes: number; categorias: number }>;
