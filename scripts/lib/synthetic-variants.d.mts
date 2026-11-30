// Tipos das exports de synthetic-variants.mjs para o typecheck de tests/ (#342); o .mjs é a fonte — mantenha em sincronia.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- corpo JSON do Redmine sem esquema, como o any do JSDoc do .mjs
type Json = any;
type Recording = { schemaVersion: string; baseUrl: string; baseIssueIds: number[]; attachment: object; interactions: Array<Record<string, Json>> };

export function syntheticVariants(recording: Recording): {
  schemaVersion: string;
  synthetic: boolean;
  generatedWith: string;
  derivedFrom: string;
  note: string;
  baseUrl: string;
  baseIssueIds: number[];
  attachment: object;
  interactions: Json[];
};
export function serializedVariants(recording: Recording): string;
