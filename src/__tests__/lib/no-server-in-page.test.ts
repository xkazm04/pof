/**
 * A page takes no code that only a server can run. One such import, however deep, and the whole page fails to load,
 * while every other test passes: tests run in Node, where `node:fs` is there.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join } from 'node:path';

const IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:([^;'"]*?)\s*from\s*)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm;
const TYPES_ONLY = /^\{(\s*type\s[^,}]+,?)+\s*\}$/;
const BUILTIN = new Set(builtinModules);
const SERVER = (spec: string) => spec.startsWith('node:') || BUILTIN.has(spec) || spec === 'better-sqlite3' || spec === 'server-only';

const parsed = new Map<string, string[]>();
/** Kept per text: hundreds of pages reach the same files. */
function imports(text: string): string[] {
  const had = parsed.get(text) ?? [...text.matchAll(IMPORT)].filter((m) => !TYPES_ONLY.test((m[1] ?? '').trim())).map((m) => m[2] ?? m[3]);
  parsed.set(text, had);
  return had;
}

function fileOf(from: string, spec: string): string | undefined {
  const base = spec.startsWith('@/') ? join('src', spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  return base ? ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((e) => base + e).find((f) => existsSync(f) && statSync(f).isFile() && /\.tsx?$/.test(f)) : undefined;
}

/** The way from a page file to the first server-only module it reaches, or null. */
function wayToServer(start: string, read = (f: string) => readFileSync(f, 'utf8'), resolve = fileOf): string[] | null {
  const cameFrom = new Map<string, string | null>([[start, null]]), queue = [start];
  for (const file of queue) {
    for (const spec of imports(read(file))) {
      if (SERVER(spec)) {
        const way = [spec];
        for (let at: string | null | undefined = file; at; at = cameFrom.get(at)) way.unshift(at.replace(/\\/g, '/'));
        return way;
      }
      const next = resolve(file, spec);
      if (next && !cameFrom.has(next)) { cameFrom.set(next, file); queue.push(next); }
    }
  }
  return null;
}

const clients = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !f.startsWith('__tests__')).map((f) => join('src', f))
  .filter((f) => /^\s*(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use client['"]/.test(readFileSync(f, 'utf8')));

describe('what a page imports', () => {
  it('is followed through other files, and types are left out', () => {
    const files: Record<string, string> = {
      page: "import { a } from './mid';", mid: "import type { X } from 'node:fs';\nimport { type Y } from 'node:path';\nexport { b } from './deep';", deep: "import fs from 'node:fs';", fine: "import type { X } from './deep';",
    };
    const way = (start: string) => wayToServer(start, (f) => files[f], (_, spec) => (spec.startsWith('./') ? spec.slice(2) : undefined));
    expect(way('page')).toEqual(['page', 'mid', 'deep', 'node:fs']);
    expect(way('fine')).toBeNull();
  });

  it('never reaches code that only a server can run', () => {
    expect(clients.length).toBeGreaterThan(100);
    const known = new Map<string, string>();
    const read = (f: string) => { if (!known.has(f)) known.set(f, readFileSync(f, 'utf8')); return known.get(f)!; };
    // One wrong import breaks every page above it: said once, by its last steps.
    expect([...new Set(clients.flatMap((f) => wayToServer(f, read)?.slice(-3).join(' -> ') ?? []))]).toEqual([]);
  });
});
