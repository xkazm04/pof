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
