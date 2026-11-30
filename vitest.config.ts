import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    // Estabilização definitiva do #130: os testes de teclado da TUI dependem
    // do pipeline assíncrono de input do Ink (useInput re/subscreve em efeitos
    // pós-commit). Sob contenção de CPU (muitos workers em paralelo), escritas
    // no stdin caem em janelas sem listener — flaky que, com a suíte grande,
    // virou falha consistente. Arquivos rodam SERIALIZADOS (determinístico);
    // o paralelismo pode voltar por sharding no CI (M5) se o tempo pesar.
    fileParallelism: false,
    coverage: {
      provider: 'v8',
      // scripts/lib entra no threshold desde o gap #320 (seed, E2E e gravação
      // de fixtures), com piso próprio de 90 além do global (#343). Em e2e-shared.mjs
      // só o cliente MCP stdio real fica fora, via comentário v8 ignore no código.
      include: ['src/**/*.{ts,tsx}', 'scripts/lib/**/*.mjs'],
      // Arquivos só de tipos/interfaces não têm código executável; o v8 os conta
      // como 0% e polui o relatório (gap #87, NIT). Sem impacto no threshold real.
      exclude: ['src/**/types.ts'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
        'scripts/lib/**': { lines: 90, functions: 90, branches: 90, statements: 90 },
        'src/bundle/fence.ts': { lines: 90, functions: 90, branches: 90, statements: 90 }, // fuga da fence (M7-02)
        // Catálogo i18n (#264): módulo pequeno e sem I/O — piso cheio, cada ramo do fallback testado.
        'src/i18n/**': { lines: 100, functions: 100, branches: 100, statements: 100 },
      },
    },
  },
});
