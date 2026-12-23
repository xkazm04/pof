/**
 * Server-only (git, read-only): the agent op `finishThought`. Poof merges nothing for a session thought; it only checks
 * that the commit the session names is in the game's repository, reachable from its current HEAD and not older than the
 * thought (committer date). The check results are the session's own report (`finishSessionThought` says so in the history and writes no evidence).
 */
import { FinishThoughtBodySchema, runParse, type FinishThoughtBody, type Thought } from '@pof-std/contracts';
import { runGit, type GitRun } from '@/lib/dispatch/git';
import { finishRefusal, finishSessionThought, type FinishedCommit } from '@/lib/dispatch/thoughtStore';
import { gameRootFor, noGameRootReason } from '@/lib/games/gameRoot';
import { issuesText, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';
import { ok, err, type Result } from '@/types/result';

async function lookUp(gameId: string, commit: string | undefined, createdAt: string, git: GitRun): Promise<Result<FinishedCommit, string>> {
  const root = gameRootFor(gameId);
  if (!root) return err(noGameRootReason(gameId));
  const inside = await git(root, ['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok) {
    if (!/not a git repository/i.test(inside.error)) return err(`the game's repository could not be read: ${inside.error}`);
    return commit ? err(`the game's folder is not a git repository, so commit ${commit} can not be checked; leave commit out`) : ok({ commit: null });
  }
  if (!commit) return err('name the commit that holds the finished work (git rev-parse HEAD in the game folder)');
  const full = await git(root, ['rev-parse', '--verify', '--quiet', `${commit}^{commit}`]);
  if (!full.ok) return err(`there is no commit ${commit} in the game's repository; commit the work and name that commit`);
  const sha = full.data.trim();
  const reachable = await git(root, ['merge-base', '--is-ancestor', sha, 'HEAD']);
  if (!reachable.ok) return err(`commit ${commit} is not part of the game's current branch (not reachable from HEAD)`);
  const stamp = await git(root, ['show', '-s', '--format=%ct', sha]);
  if (!stamp.ok) return err(`the date of commit ${commit} could not be read: ${stamp.error}`);
  // Git keeps whole seconds: a commit of the thought's own second is not older than it.
  if (!(Number(stamp.data.trim()) >= Math.floor(Date.parse(createdAt) / 1000))) {
    return err(`commit ${commit} is older than this thought; name the commit that holds its work`);
  }
  return ok({ commit: sha });
}

export async function finishThought(gameId: string, body: FinishThoughtBody, opts: WriteOpts & { git?: GitRun } = {}): Promise<WriteResult<{ thought: Thought }>> {
  const parsed = runParse(FinishThoughtBodySchema, body);
  if (!parsed.ok) return { ok: false, error: issuesText('', parsed.issues), status: 400 };
  const open = finishRefusal(gameId, parsed.value, opts);
  if (!open.ok) return open;
  // A failed check needs no commit: the work is not finished.
  if (open.data.failed) return finishSessionThought(gameId, parsed.value, { commit: null }, opts);
  const found = await lookUp(gameId, parsed.value.commit, open.data.createdAt, opts.git ?? runGit);
  if (!found.ok) return { ok: false, error: found.error, status: 409 };
  return finishSessionThought(gameId, parsed.value, found.data, opts);
}
