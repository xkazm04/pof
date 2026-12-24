/** Invented games in the shapes the Combat lab reads: a lab game's tables and test file, and a `pof.combat/1` file of any size. */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export function put(root: string, rel: string, value: unknown): void {
  const at = path.join(root, rel);
  fs.mkdirSync(path.dirname(at), { recursive: true });
  fs.writeFileSync(at, typeof value === 'string' ? value : JSON.stringify(value));
}

/** A commit with the given date, so a test knows what the history says. */
export function commit(root: string, at: string, ...files: string[]): void {
  const run = (...args: string[]) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args],
    { stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_DATE: at, GIT_COMMITTER_DATE: at } });
  if (!fs.existsSync(path.join(root, '.git'))) run('init', '-q');
  run('add', '--', ...files);
  run('commit', '-q', '-m', 'x', '--', ...files);
}

export const TABLES = 'project/data/tables';

export const TTK = {
  schema: 'gtai.ttk/1', limit_s: 30, seeds: 5, first_seed: 1,
  rows: [
    { weapon: 'pea_gun', kind: 'clerk', face: 'front', type: 'pierce', median_s: 0.117, n: 5 },
    { weapon: 'pea_gun', kind: 'clerk', face: 'rear', type: 'pierce', median_s: 0.1, n: 5 },
    { weapon: 'pea_gun', kind: 'swat', face: 'front', type: 'pierce', median_s: null, n: 5 },
    { weapon: 'claw', kind: 'clerk', face: 'front', type: 'rend', median_s: 22.18, n: 3 },
    { weapon: 'claw', kind: 'swat', face: 'rear', type: 'rend', median_s: 0, n: 5 },
  ],
  rows_off: [{ weapon: 'pea_gun', kind: 'clerk', face: 'front', type: 'pierce', median_s: 99, n: 5 }],
};

/** A lab game: its tables, its enemy register that names the current test, and the test's file. */
export function labGame(root: string, night = 'evidence/night_seven/ttk.json'): void {
  put(root, `${TABLES}/weapons.json`, { weapons: [{ id: 'pea_gun', damage: 1 }, { id: 'new_gun', damage: 2 }, { id: 'broken_gun', damage: 2, enabled: false }] });
  put(root, `${TABLES}/rivet_melee.json`, { claw: { damage: 1 } });
  put(root, `${TABLES}/melee_weapons.json`, { weapons: { spoon: { damage: 1 } } });
  put(root, `${TABLES}/enemies.json`, { archetypes: [{ id: 'clerk', hp: 1 }, { id: 'swat', hp: 3 }, { id: 'late_one', hp: 1 }] });
  put(root, `${TABLES}/enemy_register.json`, { stages: [{ id: 'data' }, { id: 'ttk_band', source: night }] });
  put(root, night, TTK);
}

export function combatFile(weapons: number, enemies: number, views = ['front', 'rear']) {
  const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => ({ id: `${p}${i}`, name: `${p.toUpperCase()} ${i}` }));
  return {
    format: 'pof.combat/1', ranAt: '2026-12-01T20:00:00Z', limitSeconds: 30, middle: 'median', weapons: ids('w', weapons), enemies: ids('e', enemies),
    cells: views.flatMap((from) => ids('w', weapons).flatMap((w, i) => ids('e', enemies).map((e, j) => ({ weapon: w.id, enemy: e.id, from, seconds: (i + j) % 17 === 0 ? null : ((i * 31 + j * 7) % 290) / 10, runs: 5 })))),
  };
}
