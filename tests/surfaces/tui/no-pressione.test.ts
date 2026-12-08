/**
 * Varredura de microcopy (#399): nenhum texto desenhado pela TUI diz
 * "Pressione X para…". Os rodapés e dicas seguem o padrão `tecla verbo, …`
 * (`components/shortcut-footer.tsx`).
 *
 * Varre o código de `src/surfaces/tui` sem os comentários: docblock pode citar
 * a frase antiga para explicar a troca, texto de tela não.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const TUI_DIR = fileURLToPath(new URL('../../../src/surfaces/tui', import.meta.url));

/** Arquivos-fonte (.ts/.tsx) sob `dir`, recursivo. */
function listSourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    if (statSync(fullPath).isDirectory()) return listSourceFiles(fullPath);
    return /\.tsx?$/.test(entry) ? [fullPath] : [];
  });
}

/** O código sem comentários de bloco (inclusive `{/* … *\/}` do JSX) e de linha. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1'); // ingênuo: /* ou // dentro de string confundem a remoção
}

describe('TUI: microcopy sem "Pressione"', () => {
  const files = listSourceFiles(TUI_DIR);

  it('encontrou os arquivos da TUI (sanity check da varredura)', () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it("nenhum código fora de comentário contém 'pressione'", () => {
    const offenders = files
      .filter((file) => /pressione/i.test(withoutComments(readFileSync(file, 'utf8'))))
      .map((file) => relative(TUI_DIR, file));
    expect(offenders).toEqual([]);
  });
});
