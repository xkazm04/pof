/**
 * Read and check `<starters>/index.json` (`pof.starters/1`, contract in `standard/starters/README.md`).
 * Hand-checked rather than a zod schema so this package needs nothing beyond Node and `@pof-std/contracts`.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export const STARTERS_FORMAT = 'pof.starters/1';
export const STARTER_FRAMEWORKS = ['web-action', 'decision-story'] as const;
export type StarterFramework = (typeof STARTER_FRAMEWORKS)[number];

export interface Starter {
  genre: string;
  framework: StarterFramework;
  dir: string;
  title: string;
  pitch: string;
  status: 'pending' | 'ready';
}

export type StartersRead = { ok: true; starters: Starter[] } | { ok: false; reason: string };

const SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;

function checkStarter(x: unknown, i: number): Starter | string {
  const at = `starters[${i}]`;
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return `${at} is not an object`;
  const o = x as Record<string, unknown>;
  for (const k of ['genre', 'framework', 'dir', 'title', 'pitch', 'status']) {
    if (typeof o[k] !== 'string' || (o[k] as string).trim() === '') return `${at}.${k} must be a non-empty string`;
  }
  const s = o as Record<string, string>;
  if (!SLUG.test(s.genre)) return `${at}.genre ${JSON.stringify(s.genre)} is not a slug`;
  if (!SLUG.test(s.dir)) return `${at}.dir ${JSON.stringify(s.dir)} is not a folder name beside index.json`;
  if (!(STARTER_FRAMEWORKS as readonly string[]).includes(s.framework)) {
    return `${at}.framework ${JSON.stringify(s.framework)} is not one of ${STARTER_FRAMEWORKS.join(', ')}`;
  }
  if (s.status !== 'pending' && s.status !== 'ready') return `${at}.status ${JSON.stringify(s.status)} is not "pending" or "ready"`;
  return {
    genre: s.genre,
    framework: s.framework as StarterFramework,
    dir: s.dir,
    title: s.title,
    pitch: s.pitch,
    status: s.status,
  };
}

/** Pure: check a parsed index. */
export function parseStartersIndex(json: unknown): StartersRead {
  if (typeof json !== 'object' || json === null || Array.isArray(json)) return { ok: false, reason: 'index.json is not a JSON object' };
  const o = json as Record<string, unknown>;
  if (o.format !== STARTERS_FORMAT) return { ok: false, reason: `index.json format is ${JSON.stringify(o.format)}, expected "${STARTERS_FORMAT}"` };
  if (!Array.isArray(o.starters)) return { ok: false, reason: 'index.json has no "starters" array' };
  const starters: Starter[] = [];
  const seen = new Set<string>();
  for (const [i, x] of o.starters.entries()) {
    const r = checkStarter(x, i);
    if (typeof r === 'string') return { ok: false, reason: `index.json ${r}` };
    if (seen.has(r.genre)) return { ok: false, reason: `index.json lists genre "${r.genre}" twice` };
    seen.add(r.genre);
    starters.push(r);
  }
  return { ok: true, starters };
}

export function readStartersIndex(startersDir: string): StartersRead {
  const file = join(startersDir, 'index.json');
  if (!existsSync(file)) return { ok: false, reason: `${file} does not exist` };
  let json: unknown;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    return { ok: false, reason: `${file} is not JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  const r = parseStartersIndex(json);
  return r.ok ? r : { ok: false, reason: `${file}: ${r.reason.replace(/^index\.json /, '')}` };
}

export type StarterLookup =
  | { kind: 'ready'; starter: Starter; dir: string }
  | { kind: 'pending'; starter: Starter; ready: Starter[] }
  | { kind: 'unknown'; all: Starter[] }
  | { kind: 'missing'; starter: Starter; dir: string };

/** Find a genre (case-insensitive id match) and check its folder exists when it is ready. */
export function findStarter(startersDir: string, starters: readonly Starter[], genre: string): StarterLookup {
  const want = genre.trim().toLowerCase();
  const starter = starters.find((s) => s.genre === want);
  if (starter === undefined) return { kind: 'unknown', all: [...starters] };
  if (starter.status === 'pending') return { kind: 'pending', starter, ready: starters.filter((s) => s.status === 'ready') };
  const dir = join(startersDir, starter.dir);
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { kind: 'missing', starter, dir };
  return { kind: 'ready', starter, dir };
}

/** One line per starter: `  <id>  <title> - <pitch>` (aligned). */
export function formatStarterList(starters: readonly Starter[], withStatus = false): string {
  const w = Math.max(0, ...starters.map((s) => s.genre.length));
  return starters
    .map((s) => `  ${s.genre.padEnd(w)}  ${s.title}${withStatus && s.status === 'pending' ? ' (not ready yet)' : ''} - ${s.pitch}`)
    .join('\n');
}
