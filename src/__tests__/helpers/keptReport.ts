/**
 * A check file a test's passing check can name. `keptReport` gives the game a folder of its own with one commit, since a check
 * file proves only what it says about a commit, and keeps a real one there. Not in Poof's area: the test files that run
 * beside each other share that folder, and each has another commit.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { gameRootEnvVar } from '@/lib/games/gameRoot';
import { makeTempDir } from './temp-dirs';

/** One more commit in a folder, a git repository from then on; returns its id. */
export function commitIn(root: string): string {
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' }).trim();
  if (!fs.existsSync(path.join(root, '.git'))) git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'more');
  return git('rev-parse', 'HEAD');
}

/** The text of a `pof.evidence/1` file that says three things were counted and passed at `commit`; `over` plants a fault (`undefined` leaves a field out). */
export const checkFile = (gameId: string, commit: string, over: Record<string, unknown> = {}): string => JSON.stringify({
  schema: 'pof.evidence/1', kind: 'report', gameId, commit, builtAt: '2026-12-21T09:00:00.000Z', engine: { kind: 'other' }, status: 'pass', summary: 'All of it passed',
  counts: { passed: 3, failed: 0, skipped: 0 }, ...over,
});

/** The folder made for each game of this test file, and what its folder's variable was before. */
const games = new Map<string, { root: string; head: string; variable: string; was: string | undefined }>();

/** Writes `report.json` for the game, a check file that passes at the commit the game is at, and returns the reference a check names it by. */
export function keptReport(gameId: string): string {
  let game = games.get(gameId);
  if (!game) {
    const root = makeTempDir('pof-kept-report-'), variable = gameRootEnvVar(gameId);
    game = { root, head: commitIn(root), variable, was: process.env[variable] };
    games.set(gameId, game);
    process.env[variable] = root;
  }
  fs.writeFileSync(path.join(game.root, 'report.json'), checkFile(gameId, game.head));
  return 'report.json';
}

/** Gives the games back the folders they had. The folders made here go with the test run's own. */
export function dropReports(): void {
  for (const { variable, was } of games.values()) {
    if (was === undefined) delete process.env[variable];
    else process.env[variable] = was;
  }
  games.clear();
}
