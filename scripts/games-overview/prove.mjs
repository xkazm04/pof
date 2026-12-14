import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { api, lib, ui } from './boundaries.mjs';

// Exercise the same entry point, including the compiler and bundler. Never edit
// the production sources or "fix" a drifting checked-in file during this proof.
const root = mkdtempSync(join(tmpdir(), 'pof-blueprint-'));
function write(file, text) {
  const path = join(root, file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}
function exercise(status, title) {
  const run = spawnSync(process.execPath, ['scripts/games-overview/check.mjs', '--fixture', root],
    { encoding: 'utf8' });
  if (run.error) throw run.error;
  process.stdout.write(title + ' exit=' + run.status + '\n' + run.stdout + run.stderr);
  assert.equal(run.status, status);
  return run.stderr;
}

try {
  exercise(2, 'empty');
  const binding = "{mode: 'cast', key: 'Enter'}";
  write(ui + '/Blueprint.tsx', "export { Overview } from './Overview'; export const loadCast = () => import('./Cast');");
  write(ui + '/keys.ts', 'export const KEYMAP = [' + binding + '] as const;');
  write(ui + '/Overview.tsx', "export const Overview = () => 'Overview';");
  write(ui + '/Cast.tsx', "export const Cast = () => 'Cast';");
  write(ui + '/card.css', '.card { color: var(--lab-ink); font-size: var(--lab-fs-xs); }');
  write(lib + '/types.ts', 'export type Id = string;');
  write(lib + '/server/read.ts', 'export const read = () => true;');
  write(api + '/route.ts', 'export const GET = () => new Response();');
  const generate = spawnSync(process.execPath, [resolve('scripts/generate-blueprint.mjs')],
    { cwd: root, encoding: 'utf8' });
  assert.equal(generate.status, 0, generate.stderr);
  exercise(0, 'clean fixture');

  write(ui + '/keys.ts', 'export const KEYMAP = [' + binding + ', ' + binding + '] as const;');
  write(ui + '/Cast.tsx', "export const Cast = () => 'In this prototype';");
  write(ui + '/Overview.tsx', "export const Overview = () => '" + 'x'.repeat(400000) + "';");
  write('src/components/gameHome.tsx', 'export const stale = true;');
  write('src/components/other.ts', "export { stale } from './gameHome';");
  write(ui + '/card.css', '.card { color: #fed; font-size: 13px; }\n' + '/* row */\n'.repeat(400));
  appendFileSync(join(root, ui, 'tokens.css'), '\n/* drift */\n');
  appendFileSync(join(root, ui, 'tokens.ts'), '\n/* drift */\n');
  write(lib + '/types.ts', [
    "import './server/read';",
    "import { Signature } from './shape';",
    'const unsafe: any = JSON.parse("{}") as unknown as string;',
    "window.addEventListener('keydown', () => {});",
    'try { throw new Error(); } catch { /* ignored */ }',
    'Promise.reject().catch(() => {});',
    'const index: string = ["value"][5];',
    'const exact: { name?: string } = { name: undefined };',
    'enum Status { Bad }',
    'export function implicit(value) { return value; }',
  ].join('\n'));
  write(lib + '/shape.ts', 'export interface Signature { id: string }');
  write(lib + '/server/read.ts', "import '../types';");
  const errors = exercise(1, 'seeded violations');
  for (const rule of ['boundaries', 'cycles', 'hygiene', 'size', 'tokens', 'token-drift', 'type-floor',
    'narration', 'keymap', 'strict', 'bundle', 'reachability']) {
    assert.ok(errors.includes('[' + rule + ']'), 'Undetected rule ' + rule);
  }
  for (const detail of ['shared -> server', 'explicit any', 'double assertion', 'JSON.parse', 'raw keydown',
    'swallowed catch', 'swallowed rejection', '401/400 LOC', 'duplicate cast/enter', 'Overview JS',
    'TS2322', 'TS2375', 'TS1484', 'TS1294', 'TS7006', 'retired file', 'retired reference', 'Cast JS']) {
    assert.ok(errors.includes(detail), 'Undetected seed ' + detail);
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
