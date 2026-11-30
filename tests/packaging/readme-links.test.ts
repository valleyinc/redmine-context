import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * O README é renderizado no npmjs.com a partir do tarball, que só leva o que
 * está em `files` do package.json (#345). Link relativo para fora disso
 * (`documentation/`, `demo/`...) quebra lá: tem de ser URL absoluta.
 */
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Alvos relativos de links e imagens do Markdown, fora de blocos de código. */
function relativeTargets(markdown: string): string[] {
  const targets: string[] = [];
  let inFence = false;
  for (const line of markdown.split('\n')) {
    if (line.trimStart().startsWith('```')) inFence = !inFence;
    if (inFence) continue;
    const prose = line.replace(/`[^`]*`/g, '');
    for (const match of prose.matchAll(/\]\(([^)\s]+)\)|src="([^"]+)"/g)) {
      const target = match[1] ?? match[2] ?? '';
      if (/^([a-z]+:|#)/i.test(target)) continue;
      targets.push(target.split('#')[0] ?? '');
    }
  }
  return targets;
}

/** Está dentro de algum item de `files` (o item em si ou algo abaixo dele)? */
function isPublished(target: string, files: string[]): boolean {
  const path = target.replace(/^\.\//, '');
  for (const entry of files) {
    if (path === entry || path.startsWith(`${entry}/`)) return true;
  }
  return false;
}

describe('README: links que funcionam no npmjs.com', () => {
  const pkg = JSON.parse(readFileSync(`${ROOT}package.json`, 'utf8')) as { files: string[] };
  const readme = readFileSync(`${ROOT}README.md`, 'utf8');

  it('todo link relativo aponta para algo publicado em `files`', () => {
    const outside: string[] = [];
    for (const target of relativeTargets(readme)) {
      if (!isPublished(target, pkg.files)) outside.push(target);
    }
    expect(outside).toEqual([]);
  });

  it('o extrator pega links e imagens relativos e ignora URL, âncora e código', () => {
    const sample = [
      '[a](documentation/x.md#y) ![b](demo/c.gif) <img src="demo/d.png">',
      '[e](https://x.dev) [f](#g) `[h](scripts/i.mjs)`',
      '```',
      '[j](tests/k.ts)',
      '```',
    ].join('\n');
    expect(relativeTargets(sample)).toEqual(['documentation/x.md', 'demo/c.gif', 'demo/d.png']);
    expect(isPublished('dist/index.js', ['dist'])).toBe(true);
    expect(isPublished('./LICENSE', ['LICENSE'])).toBe(true);
    expect(isPublished('distrib/x', ['dist'])).toBe(false);
  });
});
