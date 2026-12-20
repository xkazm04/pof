/**
 * engine-stream's decode path runs in a browser worker and in the page: no file in `src/` imports a Node builtin, and
 * the worker's code paths never name `document` or `window`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const files = readdirSync(SRC).filter((f) => f.endsWith('.ts'));
const SPECIFIERS = [/\b(?:import|export)\s+(?:type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g, /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g];
const BUILTINS = new Set(builtinModules.map((m) => m.split('/')[0]));
/** Comments may say "document" in prose; code may not. */
const code = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('engine-stream src is browser safe', () => {
  it('imports no node: module and no bare Node builtin', () => {
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const src = readFileSync(join(SRC, f), 'utf8');
      for (const re of SPECIFIERS) {
        for (const m of src.matchAll(re)) {
          const s = m[1];
          expect(s.startsWith('node:') || BUILTINS.has(s.split('/')[0]), `${f} imports ${s}`).toBe(false);
        }
      }
    }
  });

  it('the worker code paths never use document or window', () => {
    for (const f of ['decodeService.ts', 'decodeWorker.ts', 'codec.ts']) {
      const src = code(readFileSync(join(SRC, f), 'utf8'));
      expect(/\b(document|window)\b/.test(src), `${f} uses document or window`).toBe(false);
    }
  });
});

/**
 * Every module the decode worker loads at run time, from its entry: relative imports and `@pof-std/<name>` imports
 * (through that package's `src/index.ts`) are followed; only `import type` and `export type` statements are skipped.
 * An import whose names are all inline `type` is followed: under `verbatimModuleSyntax` it stays as a bare import of
 * the module. Bundlers are not asked, so no tree shaking can hide what the source pulls in. Answers the reached files
 * and the outside packages they import, each with the file that imports it.
 */
function runtimeImportGraph(entry: string): { files: string[]; external: { specifier: string; from: string }[] } {
  const packages = fileURLToPath(new URL('../../', import.meta.url));
  const statement = /\b(import|export)\s+(type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g;
  const seen = new Set<string>();
  const external: { specifier: string; from: string }[] = [];
  const todo = [entry];
  while (todo.length > 0) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const src = code(readFileSync(file, 'utf8'));
    for (const m of src.matchAll(statement)) {
      if (m[2] !== undefined) continue; // import type / export type: erased
      const s = m[3];
      if (s.startsWith('.')) todo.push(join(file, '..', s));
      else if (s.startsWith('@pof-std/')) {
        const name = s.slice('@pof-std/'.length);
        if (name.includes('/')) throw new Error(`${file} imports a subpath ${s}; teach the walk its resolution`);
        todo.push(join(packages, name, 'src', 'index.ts'));
      } else external.push({ specifier: s, from: file });
    }
  }
  return { files: [...seen].sort(), external };
}

describe('the decode worker loads no contract parser', () => {
  it('its static run-time import graph reaches no zod import and no module of @pof-std/contracts', () => {
    const g = runtimeImportGraph(join(SRC, 'decodeWorker.ts'));
    // The walk does reach the shared readers the worker needs.
    expect(g.files.some((f) => /engine-world[\\/]src[\\/]terrainMesh\.ts$/.test(f))).toBe(true);
    const zod = g.external.filter((e) => e.specifier === 'zod' || e.specifier.startsWith('zod/'));
    expect(zod.map((e) => `${e.from} imports ${e.specifier}`)).toEqual([]);
    const contracts = g.files.filter((f) => /[\\/]contracts[\\/]src[\\/]/.test(f));
    expect(contracts, 'the worker reaches @pof-std/contracts at run time (its zod schemas are top-level calls a bundler keeps)').toEqual([]);
  });
});
