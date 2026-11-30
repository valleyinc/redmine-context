// Tipos das exports de e2e-shared.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo JSON do Redmine sem esquema, como o any do JSDoc do .mjs
type Json = any;
type RunResult = { code: number; stdout: string; stderr: string };
type McpResult = { text: string; isError: boolean };
type Format = 'markdown' | 'json';

export const ROOT: string;
export const CLI: string;
export const BASE: string;
export const SUBJECTS: string[];
export const ATTACH_FILENAME: 'fixture-note.txt';
export function sleep(ms: number): Promise<unknown>;
export function run(cmd: string, args: string[], opts?: { env?: NodeJS.ProcessEnv; cwd?: string; mirror?: boolean; timeoutMs?: number }): Promise<RunResult>;
export function fail(msg: string): void;
export function api(method: string, path: string, body?: unknown, opts?: { timeoutMs?: number }): Promise<{ status: number; ok: boolean; json: Json; text: string }>;
export function createE2E(deps: { log: (msg: string) => void; mcpClientName?: string }): {
  fetchAdminApiKey: () => Promise<string>;
  resolveIds: () => Promise<number[]>;
  newestIssueIds: (count: number) => Promise<number[]>;
  cliIssue: (id: number, apiKey: string, extraArgs?: string[]) => Promise<RunResult>;
  cliLast: (apiKey: string, extraArgs?: string[]) => Promise<RunResult>;
  mcpCallTool: (apiKey: string, toolName: string, args: Record<string, unknown>) => Promise<McpResult>;
  mcpGetIssueContext: (apiKey: string, args: { issue_id: number; format?: Format }) => Promise<McpResult>;
  mcpGetLast: (apiKey: string, args: { order?: 'updated' | 'created' | 'priority'; count?: number; format?: Format }) => Promise<McpResult>;
  grepAll: (label: string, hay: string, needles: string[]) => string[];
};
export function expectationsFor(ids: number[]): Record<number, string[]>;
