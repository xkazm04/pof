/**
 * What the pages load before they can start. The index of `@pof-std/contracts`, `@/lib/floor/types` and the record page
 * models build the schemas of every format when they are loaded (about 190 KB on each page, 2026-12-24), and one
 * constant taken from them brings all of it. The chain is followed, because it came through `src/lib` last time.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const HEAVY = ['@pof-std/contracts', 'src/lib/floor/types.ts', 'src/lib/floor/model/l2.ts'];
const FROM = /(?:^|\n)\s*(?:import|export)\s+(?!type\b)([^;'"]*?)\s*(?:from\s*)?['"]([^'"]+)['"]/g;
const onlyTypes = (names: string) => /^\{[^}]*\}$/.test(names) && names.slice(1, -1).split(',').map((n) => n.trim()).filter(Boolean).every((n) => n.startsWith('type '));
const isFile = (p: string) => fs.existsSync(p) && fs.statSync(p).isFile();

function target(from: string, spec: string): string | undefined {
  if (HEAVY.includes(spec)) return spec;
  const base = spec.startsWith('@/') ? `src/${spec.slice(2)}` : spec.startsWith('.') ? path.posix.join(path.posix.dirname(from), spec)
    : spec.startsWith('@pof-std/contracts/') ? `standard/packages/contracts/src/${spec.slice('@pof-std/contracts/'.length)}` : undefined;
  return base && ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((e) => base + e).find(isFile);
}

const imports = new Map<string, string[]>();
function valueImports(file: string): string[] {
  const had = imports.get(file);
  if (had) return had;
  const code = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const found = [...code.matchAll(FROM)].flatMap(([, names, spec]) => (onlyTypes(names.trim()) ? [] : target(file, spec) ?? []));
  imports.set(file, found);
  return found;
}

/** The shortest way from a file to one of the `heavy` modules, as the files on it. */
function chain(start: string, heavy: readonly string[] = HEAVY): string[] | undefined {
  const cameFrom = new Map<string, string | undefined>([[start, undefined]]), queue = [start];
  for (let f = queue.shift(); f; f = queue.shift()) for (const to of valueImports(f)) {
    if (cameFrom.has(to)) continue;
    cameFrom.set(to, f);
    if (heavy.includes(to)) { const way: string[] = []; for (let k: string | undefined = to; k; k = cameFrom.get(k)) way.unshift(k); return way; }
    queue.push(to);
  }
  return undefined;
}

const clientFiles = fs.readdirSync('src/components', { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.tsx?$/.test(f)).map((f) => `src/components/${f.replace(/\\/g, '/')}`)
  .filter((f) => /^\s*(?:\/\*[\s\S]*?\*\/\s*)?['"]use client['"]/.test(fs.readFileSync(f, 'utf8')));

describe('a page component', () => {
  it('reaches no module that builds every schema: take the name from `@pof-std/contracts/plain` or `model/l2Kinds`', () => {
    expect(clientFiles.length).toBeGreaterThan(50);
    expect(clientFiles.flatMap((f) => { const way = chain(f); return way ? [way.join(' > ')] : []; })).toEqual([]);
  });

  it('starts `/` with the plan alone: the other layers load apart (`shell/layers.tsx`), so take what you need from a file of its own', () => {
    const layers = ['rooms/RoomPage.tsx', 'lore/LoreBoard.tsx', 'l2/L2Page.tsx', 'hall/HallApp.tsx', 'story/StoryRoom.tsx', 'combat/CombatRoom.tsx', 'find/FindDialog.tsx'].map((f) => `src/components/floor/${f}`);
    expect(layers.filter((f) => !isFile(f))).toEqual([]);
    expect(chain('src/components/floor/home/FloorHome.tsx', layers)?.join(' > ')).toBeUndefined();
    expect(chain('src/components/floor/home/FloorHome.tsx', ['src/components/floor/plan/PlanView.tsx'])).toBeDefined();
  });

  it('is followed through the files it imports, and a type costs nothing', () => {
    expect(chain('src/lib/floor/read/theme.ts')?.at(-1)).toBe('@pof-std/contracts');
    expect(chain('src/lib/floor/model/l2Kinds.ts')).toBeUndefined();
    expect(chain('standard/packages/contracts/src/plain.ts')).toBeUndefined();
  });
});
