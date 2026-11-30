// Tipos das exports de record-plan.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
export type PlannedRequest = {
  case: string;
  as: 'admin' | 'nonAdmin';
  path: string;
  query: Record<string, string>;
  status: number;
  kind: 'json' | 'binary';
};

export const ISSUE_INCLUDE: 'journals,attachments,relations,children';
export const ATTACH_FILENAME: 'fixture-note.txt';
export function recordingPlan(ids: { issueIds: number[]; attachmentId: number; activeUserId: number; lockedUserId: number }): PlannedRequest[];
export function membershipRequests(): PlannedRequest[];
export function requestUrl(request: { path: string; query: Record<string, string> }): string;
