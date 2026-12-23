/**
 * Server-only: the lanes board with git asked in the background. `readLanesBoard` reads files and asks git in one
 * synchronous pass; a git start costs over 100 ms on Windows, so a board of ten lanes held every other request for
 * seconds. Here a pass collects the questions, git answers them beside the server, and the board is read again with
 * the answers in hand. A lane needs two rounds: its tip, then the commits since its run began.
 */
import { execFile } from 'node:child_process';
import type { GameId } from '@/lib/games/types';
import { runPool } from '@/lib/judge/fleetPlan';
import { readLanesBoard, type ReadRunnersDeps } from '@/lib/games/runners/readRunners';
import type { LanesBoard } from '@/lib/games/runners/runnerTypes';

export type AskGit = (cwd: string, args: string[]) => Promise<string>;

/** Git processes at once. */
const GIT_AT_ONCE = 4;
/** Rounds of questions; a question still open after them reads as "git did not answer". */
const MAX_ROUNDS = 3;

const askGit: AskGit = (cwd, args) => new Promise((resolve) => {
  execFile('git', ['-C', cwd, ...args], { encoding: 'utf8', timeout: 4000, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (e, out) => resolve(e ? '' : out.trim()));
});

export async function readLanesBoardLive(gameId: GameId, deps: Omit<ReadRunnersDeps, 'git'> & { git?: AskGit } = {}): Promise<LanesBoard> {
  const { git = askGit, ...rest } = deps;
  const at = (deps.now ?? (() => new Date()))(); // one clock for every round, so the questions stay the same
  const answers = new Map<string, string>();
  for (let round = 0; ; round++) {
    const open = new Map<string, { cwd: string; args: string[] }>();
    const board = readLanesBoard(gameId, {
      ...rest, now: () => at,
      git: (cwd, args) => {
        const key = JSON.stringify([cwd, ...args]);
        if (!answers.has(key)) open.set(key, { cwd, args });
        return answers.get(key) ?? '';
      },
    });
    if (open.size === 0 || round === MAX_ROUNDS) return board;
    await runPool([...open], GIT_AT_ONCE, async ([key, q]) => { answers.set(key, await git(q.cwd, q.args)); });
  }
}
