// Tipos das exports de seed-cf-unlinked.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
type CfDetail = { property: string; name: string; old_value: string | null; new_value: string | null };

export function markedCfDetail(issue: { journals?: Array<{ notes?: string | null; details?: CfDetail[] }> }): CfDetail | undefined;
export function isLinked(issue: { custom_fields?: Array<{ id: number }> }, detail: { name: string }): boolean;
export function ensureUnlinkedCustomField(projectId: string, runRails?: (ruby: string) => Promise<string>): Promise<void>;
