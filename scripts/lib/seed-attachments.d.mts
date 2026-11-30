// Tipos das exports de seed-attachments.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
export function ensureFixtureAttachments(issueId: number): Promise<void>;
export function ensureAttachmentHistory(projectId: string): Promise<void>;
