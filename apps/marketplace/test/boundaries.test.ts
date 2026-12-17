// The marketplace is a separate app: it imports nothing from the studio (the repo's src/, the `@/`
// alias) and nothing else outside apps/marketplace, except the Standard's browser packages
// (standard/packages/*, allow-listed for later). It also ships no base64-in-code art.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const APP = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const REPO = path.resolve(APP, '../..');
const ALLOWED_OUTSIDE = [path.join(REPO, 'standard', 'packages') + path.sep];
const CODE = /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;
const SCANNED = ['app', 'src'];

/** Every file under `dir` (recursive), absolute. */
function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => path.join(e.parentPath, e.name));
}

/** Drops block comments and `//` line comments (not `://`), so prose about imports is not read as code. */
function stripComments(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

/** Module specifiers of static imports, re-exports, side-effect imports, dynamic import() and require(). */
export function specifiers(code: string): string[] {
  const src = stripComments(code);
  const out: string[] = [];
  const patterns = [
    /\b(?:import|export)\s[^'"`;]*?\sfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
    /\brequire\s*\(\s*['"`]([^'"`]+)['"`]\s*\)/g,
  ];
  for (const re of patterns) for (const m of src.matchAll(re)) out.push(m[1]!);
  return out;
}

/** Why `spec`, imported from `file`, breaks the boundary; `null` when it is fine. */
export function violation(file: string, spec: string): string | null {
  if (spec === '@' || spec.startsWith('@/')) return 'the studio alias `@/`';
  if (/^\/?src\//.test(spec)) return "the repo's src/ (bare path)";
  if (spec.startsWith('@pof-std/')) return null; // the Standard's packages: allowed
  const local = spec.startsWith('.') || path.isAbsolute(spec) || /^[A-Za-z]:[\\/]/.test(spec);
  if (!local) return null; // a package from node_modules, or the app's own `@m/` alias
  const target = path.resolve(path.dirname(file), spec);
  if (target === APP || target.startsWith(APP + path.sep)) return null;
  if (ALLOWED_OUTSIDE.some((root) => target.startsWith(root))) return null;
  if (target.startsWith(path.join(REPO, 'src') + path.sep) || target === path.join(REPO, 'src')) return "the repo's src/";
  return `a path outside apps/marketplace (${path.relative(REPO, target).replace(/\\/g, '/')})`;
}

function scan(): string[] {
  const problems: string[] = [];
  for (const dir of SCANNED) {
    for (const file of walk(path.join(APP, dir)).filter((f) => CODE.test(f))) {
      for (const spec of specifiers(fs.readFileSync(file, 'utf8'))) {
        const why = violation(file, spec);
        if (why) problems.push(`${path.relative(APP, file).replace(/\\/g, '/')} imports '${spec}': ${why}`);
      }
    }
  }
  return problems;
}

describe('the checker itself', () => {
  const file = path.join(APP, 'src', 'shelf', 'x.tsx');
  it('reads every import form', () => {
    const code = [
      "import a from 'react';",
      "import { b } from '@m/data/load';",
      "import type { C } from './c';",
      "import './side.css';",
      "export { d } from '../d';",
      "const e = await import('./e');",
      "const f = require('./f');",
      "// import nope from '@/lib/in-a-comment';",
      '/* import nope2 from "@/lib/in-a-block" */',
      "const url = 'https://example.org/x';",
    ].join('\n');
    expect(specifiers(code)).toEqual(['react', '@m/data/load', './c', '../d', './side.css', './e', './f']);
  });
  it('flags the studio and the outside, allows the app, packages and the Standard', () => {
    expect(violation(file, '@/lib/logger')).toMatch(/@\//);
    expect(violation(file, 'src/lib/logger')).toMatch(/src\//);
    expect(violation(file, '../../../../src/lib/logger')).toMatch(/repo's src/);
    expect(violation(file, '../../../../package.json')).toMatch(/outside/);
    expect(violation(file, '../../data/games.json')).toBeNull();
    expect(violation(file, '@m/tokens')).toBeNull();
    expect(violation(file, 'next/link')).toBeNull();
    expect(violation(file, '../../../../standard/packages/story-player/src/index')).toBeNull();
    expect(violation(file, '@pof-std/story-player')).toBeNull();
  });
});

describe('apps/marketplace boundary', () => {
  it('app/ and src/ import nothing from the studio or outside the app', () => {
    expect(scan()).toEqual([]);
  });

  it('ships no base64 art in code, data or public files', () => {
    const text = /\.(?:ts|tsx|mts|js|mjs|cjs|css|json|html|svg|md)$/;
    const hits: string[] = [];
    for (const dir of ['app', 'src', 'data', 'public', 'scripts']) {
      for (const file of walk(path.join(APP, dir)).filter((f) => text.test(f))) {
        if (/data:(?:image|font)\/[a-z0-9.+-]+;base64,/i.test(fs.readFileSync(file, 'utf8'))) hits.push(path.relative(APP, file));
      }
    }
    expect(hits).toEqual([]);
  });
});
