// Tipos das exports de seed-helpers.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo JSON do Redmine sem esquema, como o any do JSDoc do .mjs
type Json = any;

export const BASE: string;
export const USER: string;
export const AUTH: string;
export function log(msg: string): void;
export function api(method: string, path: string, body?: unknown): Promise<{ status: number; ok: boolean; json: Json; text: string }>;
export function ensureByMarker(kind: string, marker: string, create: () => Promise<Json>, parent?: string | number): Promise<Json>;
export function getIssue(id: number, include?: string): Promise<Json>;
export function putIssue(id: number, fields: Record<string, unknown>, what: string): Promise<void>;
export function uploadBytes(bytes: Buffer): Promise<string>;
