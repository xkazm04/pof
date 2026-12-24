/**
 * Server-only: the shell commands an owner's click leads to (`recipe.apply.gates`, written by an agent), and the
 * check that the click answers the list the page showed. The Hall sends the list with a fingerprint
 * (`read/hall/operations.ts`); the review and resume routes refuse a click whose fingerprint is not the list's now.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { builtInGame } from '@/lib/games/registry';

/** The owner's clicks that can lead to the commands running. */
export type GateMove = 'approve' | 'resume';

export interface GateSituation {
  state: string;
  /** A `session` thought's commands are run by the owner's session, a `poof` one's by Poof. */
  worker?: string;
  partIndex: number;
  parts: readonly { index: number; id: string; state: string }[];
}

/**
 * Which click on the thought leads to the commands now, if any: approving the last part (or a fitted recipe, which is
 * saved in the game and run later), or resuming (telling a session again) once the last part is approved.
 */
export function gateClick(t: GateSituation): { move: GateMove; fit: boolean } | null {
  const last = t.parts.at(-1);
  if (!last || t.partIndex !== last.index) return null;
  if (t.state === 'review') return { move: 'approve', fit: t.parts.length === 1 && last.id === 'fit' };
  if (last.state !== 'approved') return null;
  const again = t.state === 'stuck' || t.state === 'interrupted' || (t.state === 'applying' && t.worker === 'session');
  return again ? { move: 'resume', fit: false } : null;
}

export const commandsMark = (commands: readonly string[]): string =>
  createHash('sha256').update(JSON.stringify(commands)).digest('hex');

/**
 * Why the click is refused, or null. `seen` is the fingerprint the page sent. A page that sends none is refused when
 * there are commands; one that sends another list's is refused also when there are none now.
 */
export function commandsRefusal(t: GateSituation, commands: readonly string[], move: GateMove, seen: unknown): string | null {
  if (gateClick(t)?.move !== move) return null;
  if (seen === commandsMark(commands) || (seen === undefined && commands.length === 0)) return null;
  return move === 'approve'
    ? 'The commands this approval runs are not the ones the page showed. Read them again, then approve. Nothing was approved.'
    : 'The commands this runs are not the ones the page showed. Read them again, then press again. Nothing was run.';
}

/** The branch a thought is merged into, by the rule of `thoughtPathsFor`, read without waiting; undefined when unknown. */
export function mergeBranchOf(gameId: string, root: string | null): string | undefined {
  const declared = builtInGame(gameId)?.studio?.base;
  if (declared) return declared;
  if (!root) return undefined;
  const git = (...args: string[]): string => {
    try {
      return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', timeout: 4000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    } catch { return ''; }
  };
  return ['main', 'master'].find((b) => git('rev-parse', '--verify', '--quiet', `refs/heads/${b}`)) ?? (git('branch', '--show-current') || undefined);
}
