/**
 * Server-only (fs + git): the Cockpit's "where it stands" strip (spark game-cockpit, 2026-12-13). Every figure is
 * counted by a named reader; a reader that fails adds a line to `problems` and its figure is OMITTED (absent =
 * unknown, never 0). A room the game does not declare is simply absent, not a problem.
 *
 *  - folders:       the game's own folder and Poof's folder for it (`floor/read/places.ts`: whose a file is).
 *  - main:          `git -C <game root> log -1 --format=%h%x09%s%x09%cI main` (execFile, no shell, 5 s ceiling).
 *  - lastNight:     the newest night with a page (`listNights`).
 *  - openDecisions: open asks on the decisions board (`readDecisionsBoard`; a folder not yet on disk is 0 open).
 *  - artUnjudged:   images without keep/drop, summed over every art round (`readArtBoard`).
 */
import { execFile } from 'node:child_process';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import { pofGameDir } from '@/lib/floor/read/places';
import { decisionsRootFor } from '@/lib/games/decisions/decisionsConfig';
import { readDecisionsBoard } from '@/lib/games/decisions/readDecisions';
import { listNights } from '@/lib/games/nights/readNights';
import { STUDIO_NIGHT_ID } from '@/lib/games/nights/nightTypes';
import { readArtBoard } from '@/lib/games/art/readArtRounds';
import { isBuiltInGameId } from '@/lib/games/registry';
import type { GameDef } from '@/lib/games/types';
import type { WhereItStands } from '@/lib/games/whereTypes';

type Env = Readonly<Record<string, string | undefined>>;

export const GIT_TIMEOUT_MS = 5000;

export type GitRun = (cwd: string, args: string[]) => Promise<{ ok: true; out: string } | { ok: false; reason: string }>;

export interface WhereDeps {
  env?: Env;
  repoRoot?: string;
  now?: () => Date;
  /** Default: `git -C <cwd> <args>` through execFile with a 5 s ceiling. */
  git?: GitRun;
}

const defaultGit: GitRun = (cwd, args) => new Promise((resolve) => {
  execFile('git', ['-C', cwd, ...args], { timeout: GIT_TIMEOUT_MS, windowsHide: true, encoding: 'utf8' }, (err, stdout, stderr) => {
    if (err) resolve({ ok: false, reason: (String(stderr).trim().split('\n')[0] || err.message).slice(0, 300) });
    else resolve({ ok: true, out: String(stdout) });
  });
});

/** Does the game have its own repo to read `main` from? A godot game with a root, or any registered game (WP-H1:
 *  its registered folder is its repo). A built-in UE game reads PoF's project, which has no game `main`. */
function hasGameRepo(game: GameDef): boolean {
  if (game.engine.kind === 'undecided' || game.engine.root === null) return false;
  return game.engine.kind === 'godot' || !isBuiltInGameId(game.id);
}

async function mainOf(game: GameDef, deps: WhereDeps, problems: string[]): Promise<WhereItStands['main']> {
  if (!hasGameRepo(game)) return undefined;
  const env = deps.env ?? process.env;
  const root = gameRootFor(game.id, { env, ...(deps.repoRoot ? { repoRoot: deps.repoRoot } : {}) });
  if (!root) { problems.push(noGameRootReason(game.id, env)); return undefined; }
  // A built-in game's repo is known to keep `main`; a registered game's repo may call its branch anything (master,
  // trunk...), so it reads the checked-out HEAD instead of failing on every page with "ambiguous argument 'main'".
  const ref = isBuiltInGameId(game.id) ? 'main' : 'HEAD';
  const r = await (deps.git ?? defaultGit)(root, ['log', '-1', '--format=%h%x09%s%x09%cI', ref]);
  if (!r.ok) { problems.push(`git log ${ref} in ${root} failed: ${r.reason}`); return undefined; }
  const [sha, subject, at] = r.out.trim().split('\t');
  if (!sha || !at) { problems.push(`git log ${ref} in ${root} printed nothing usable`); return undefined; }
  return { sha, subject: subject ?? '', at };
}

export async function readWhereItStands(game: GameDef, deps: WhereDeps = {}): Promise<WhereItStands> {
  const now = deps.now?.() ?? new Date();
  const problems: string[] = [];
  const sub = { ...(deps.env ? { env: deps.env } : {}), ...(deps.repoRoot ? { repoRoot: deps.repoRoot } : {}), now: () => now };
  const root = gameRootFor(game.id, { env: deps.env ?? process.env, ...(deps.repoRoot ? { repoRoot: deps.repoRoot } : {}) });
  const out: WhereItStands = { gameId: game.id, readAt: now.toISOString(), folders: { ...(root ? { game: root } : {}), poof: pofGameDir(game.id) }, problems };

  const main = await mainOf(game, deps, problems);
  if (main) out.main = main;

  if (game.nights) {
    const list = listNights(game, sub);
    if (!list.configured) problems.push(`nights: ${list.reason ?? 'not configured'}`);
    // The Studio page (`studio`, listed first once a thread is ready) is not a night: the last NIGHT is a numbered root.
    const nights = list.nights.filter((n) => n.night !== STUDIO_NIGHT_ID);
    const at = nights.findIndex((n) => n.hasPage);
    if (at >= 0) out.lastNight = nights[at];
    // A newer night whose page can not be read would otherwise pass for one that has not ended.
    for (const n of at < 0 ? nights : nights.slice(0, at + 1)) if (n.problem) problems.push(`nights: ${n.night}: ${n.problem}`);
  }

  // The decisions board is a built-in game's room (a registered game declares no rooms yet, WP-H1).
  const decisions = isBuiltInGameId(game.id) ? decisionsRootFor(game.id, sub) : null;
  if (decisions) {
    try {
      const board = readDecisionsBoard(decisions, game.id, `/api/games/${game.id}/decisions`, now);
      // Without the answers every ask looks open, and without the folder none does: the count is unknown, so the figure is left out and the reason is given.
      if (!board.problems.some((p) => p.file === 'answers.json' || p.file === 'asks')) out.openDecisions = board.open.length;
      problems.push(...board.problems.map((p) => `decisions: ${p.file}: ${p.reason}`));
    } catch (e) {
      problems.push(`decisions: ${e instanceof Error ? e.message : 'read failed'}`);
    }
  }

  if (game.art) {
    const board = readArtBoard(game, sub);
    if (board.configured) {
      const open = board.rounds.map((r) => (r.judged === undefined ? undefined : r.images - r.judged));
      if (open.every((n) => n !== undefined)) out.artUnjudged = open.reduce((a, n) => a + n, 0);
      problems.push(...board.problems.map((p) => `art: ${p}`));
    } else problems.push(`art: ${board.reason ?? 'not configured'}`);
  }
  return out;
}
