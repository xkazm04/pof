/**
 * Server-only: the results of the checks a game runs on itself (`games/evidence/gameChecks`), as the Floor Plan says them:
 * in the room Tech, on its tile and in its band. Nobody reports them, so a game no agent has written about has them too.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { FloorL0Area, FloorL1 } from '@/lib/floor/types';
import { readGameChecks, type GameCheck } from '@/lib/games/evidence/gameChecks';
import { gitHeadOf } from '@/lib/games/godot/readEvidence';
import { repoOf } from './combat/history';
import { dependOnFile, dependOnNow } from './deps';
import { compact, trunc } from './derive';
import { perRead, type FloorGame } from './game';
import { createKeepNamed } from './keep';

/** More than this is a folder of something else: the rest is counted. */
const SENT = 60;

/** Kept through writes to the database, which say nothing about these files: git is asked again only when one moved. */
const keep = createKeepNamed<GameCheck[]>(8);

/** The commit the game is at, watched before it is read. A copy that keeps no log of its commits moves its index instead. */
function headWatched(root: string): string | null {
  dependOnFile(path.join(root, '.git'));
  const repo = repoOf(root), log = repo && path.join(repo.gitDir, 'logs', 'HEAD');
  if (repo && log) for (const f of [path.join(repo.gitDir, 'HEAD'), log, ...(fs.existsSync(log) ? [] : [path.join(repo.gitDir, 'index')])]) dependOnFile(f);
  const head = gitHeadOf(root);
  // There are commits and git named none: it was too slow. That is not an answer to keep.
  if (!head && log && fs.existsSync(log)) dependOnNow('own-checks');
  return head;
}

/** Read once per request; it stands on every file it looked at and on the commit the game is at. */
export function ownChecks(game: FloorGame): GameCheck[] {
  return perRead(game, 'own-checks', () => {
    const { root, dataIds } = game;
    if (!root) return [];
    const read = () => readGameChecks(root, dataIds, { looked: dependOnFile, headOf: headWatched, unanswered: () => dependOnNow('own-checks') });
    return game.injected ? read() : keep(game.id, read, [root, ...dataIds].join('|'));
  });
}

/** `unit-tests` as a person writes it: "Unit tests". */
const nameOf = (kind: string): string => { const words = kind.replace(/-/g, ' '); return words.charAt(0).toUpperCase() + words.slice(1); };

const named = (list: readonly GameCheck[]): string => list.slice(0, 4).map((c) => nameOf(c.kind)).join(', ') + (list.length > 4 ? ` and ${list.length - 4} more` : '');

/** What the tile and the band of the room Tech say of them; `metrics` empty when there are none. */
export function checkFigures(game: FloorGame): Pick<FloorL0Area, 'metrics' | 'damage'> {
  const checks = ownChecks(game), lost = checks.filter((c) => !c.result), old = checks.filter((c) => c.on === 'older' || c.on === 'elsewhere'), undated = checks.filter((c) => c.on === 'unknown');
  const alert = (words: string, of: readonly GameCheck[]) => {
    const failed = of.filter((c) => c.result === 'failed').length;
    return of.length ? [{ label: `${words}${!failed ? '' : of.length === 1 ? ' and failed' : `, ${failed} of them failed`}`, value: of.length, unit: 'checks', kind: 'alert' }] : [];
  };
  return {
    metrics: [
      ...checks.filter((c) => c.result).map((c) => compact({
        label: nameOf(c.kind), kind: 'check', value: c.result === 'failed' ? 'fail' : c.on === 'now' ? 'pass' : 'passed before', note: trunc(c.said, 4000),
      })),
      ...alert('did not run on the game as it is now', old),
      ...alert('ran on a version Poof can not tell', undated),
    ],
    ...(lost.length ? { damage: `${lost.length === 1 ? 'The result of a check' : `The results of ${lost.length} checks`} can not be read: ${named(lost)}.` } : {}),
  };
}

/** The room's own list of them, or undefined when the game has none. */
export function checkList(game: FloorGame): FloorL1['checks'] {
  const checks = ownChecks(game);
  if (!checks.length) return undefined;
  return compact({
    items: checks.slice(0, SENT).map((c) => compact({
      key: c.kind, label: nameOf(c.kind), result: c.result, on: c.on, behind: c.behind, commit: c.commit, at: c.at?.slice(0, 40), said: trunc(c.said, 4000), counts: c.counts, why: trunc(c.why, 4000), file: c.file,
    })),
    left: checks.length > SENT ? checks.length - SENT : undefined,
  }) as FloorL1['checks'];
}
