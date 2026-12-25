/**
 * Server-only (git, fs): what thoughts that ended long ago left on disk, cleared at server start.
 *
 *  - A work folder goes only when git says nothing is lost with it: on `thought/<id>`, no uncommitted or untracked
 *    file, nothing git ignores that a tool would not make again (`REBUILT`), no unfinished merge, no submodule commit the game does not have, no link below the top that leads out. The
 *    BRANCH is always kept. Any other folder stays and is logged with its path and why.
 *  - A terminal log goes only when it is a plain file in the thought log folder, carries Poof's header and names the
 *    work folder of such a thought.
 */
import fs from 'node:fs';
import path from 'node:path';
import { UI_TIMEOUTS } from '@/lib/constants';
import { runGit, type GitRun } from '@/lib/dispatch/git';
import { dispatchLogDir } from '@/lib/dispatch/runner';
import { listEndedThoughts, type EndedThought } from '@/lib/dispatch/thoughtStore';
import { removeThoughtWorktree, thoughtBranch, thoughtPathsFor, thoughtWorktreePath, THOUGHT_ID, type ThoughtPaths } from '@/lib/dispatch/thoughtWorktree';
import { listRegisteredGames } from '@/lib/games/registered/registeredGames';
import { BUILT_IN_GAME_IDS } from '@/lib/games/types';
import { logger } from '@/lib/logger';
import { type Result } from '@/types/result';

export interface CleanupDeps {
  listGameIds: () => string[];
  listEnded: (gameId: string) => EndedThought[];
  thoughtPaths: (gameId: string) => Promise<Result<ThoughtPaths, string>>;
  git: GitRun;
  logDir: () => string;
  now: () => number;
}

export interface CleanupReport { removed: string[]; kept: { path: string; why: string }[]; logs: string[] }

/** Folders a tool fills again by itself. Anything else git ignores (a render, an export, a local setting) is only here. */
const REBUILT = new Set([
  'node_modules', '.next', '.turbo', '.cache', 'dist', 'build', 'coverage', '__pycache__', '.pytest_cache', '.godot', '.import',
  'library', 'temp', 'obj', 'intermediate', 'deriveddatacache', 'binaries', 'target',
]);

const LOG_NAME = /^terminal_exec-[A-Za-z0-9_-]+_[0-9TZ-]+\.log$/;
const LOG_HEADER = '=== Claude Terminal Execution Started ===';
const HEADER_BYTES = 2048;

const same = (a: string, b: string) => {
  const norm = (p: string) => {
    const real = fs.realpathSync.native(p);
    return process.platform === 'win32' ? real.toLowerCase() : real;
  };
  return norm(a) === norm(b);
};

const isLink = (p: string) => fs.lstatSync(p).isSymbolicLink();

/** The first link below the top level that leads out of the folder. Top-level links are unlinked by the removal. */
function linkLeadingOut(root: string, dir = root): string | undefined {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const at = path.join(dir, e.name);
    if (e.isSymbolicLink()) {
      if (dir === root) continue;
      let to: string;
      try { to = fs.realpathSync.native(at); } catch { continue; } // leads nowhere: nothing to lose through it
      const rel = path.relative(fs.realpathSync.native(root), to);
      if (rel.startsWith('..') || path.isAbsolute(rel)) return at;
    } else if (e.isDirectory()) {
      const found = linkLeadingOut(root, at);
      if (found) return found;
    }
  }
  return undefined;
}

/** Why the folder has to stay; null when nothing would be lost with it. Reads only. */
async function whyKept(paths: ThoughtPaths, worktree: string, id: string, git: GitRun): Promise<string | null> {
  if (isLink(worktree) || !same(path.dirname(fs.realpathSync.native(worktree)), paths.worktreesDir)) {
    return `it does not sit in ${paths.worktreesDir} itself`;
  }
  const top = await git(worktree, ['rev-parse', '--show-toplevel']);
  if (!top.ok || !same(top.data.trim(), worktree)) return 'it is not a git work folder of its own';
  const repoOf = async (at: string) => git(at, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  const [mine, games] = [await repoOf(worktree), await repoOf(paths.gameRoot)];
  if (!mine.ok || !games.ok || !same(mine.data.trim(), games.data.trim())) return 'it belongs to another repository';
  const branch = await git(worktree, ['branch', '--show-current']);
  if (!branch.ok || branch.data.trim() !== thoughtBranch(id)) return `it is not on ${thoughtBranch(id)}`;
  for (const head of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
    if ((await git(worktree, ['rev-parse', '--verify', '--quiet', head])).ok) return 'it has an unfinished merge';
  }
  const status = await git(worktree, ['status', '--porcelain', '--untracked-files=normal', '--ignore-submodules=none']);
  if (!status.ok) return status.error;
  const unsaved = status.data.split(/\r?\n/).filter((line) => {
    if (!line.trim()) return false;
    const name = line.startsWith('?? ') ? line.slice(3).replace(/\/$/, '') : '';
    return !(name && !name.includes('/') && fs.existsSync(path.join(worktree, name)) && isLink(path.join(worktree, name)));
  });
  if (unsaved.length) return `it holds unsaved work (${unsaved.length} path${unsaved.length === 1 ? '' : 's'})`;
  const subs = await git(worktree, ['submodule', 'status', '--recursive']);
  if (!subs.ok) return subs.error;
  for (const line of subs.data.split(/\r?\n/)) {
    const m = /^([ +U])([0-9a-f]{40,}) (.+?)(?: \(.*\))?$/.exec(line);
    if (!m) continue;
    // A commit made in the folder's own submodule lives only there.
    if (!(await git(path.join(paths.gameRoot, m[3]), ['cat-file', '-e', `${m[2]}^{commit}`])).ok) return `the submodule ${m[3]} holds a commit the game does not have`;
  }
  const out = linkLeadingOut(worktree);
  if (out) return `the link ${out} leads out of it`;
  const ignored = await git(worktree, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']);
  if (!ignored.ok) return ignored.error;
  const own = ignored.data.split('\0').map((f) => f.trim().replace(/\/$/, '')).filter((f) => {
    if (!f || f.split('/').some((part) => REBUILT.has(part.toLowerCase()))) return false;
    return f.includes('/') || !isLink(path.join(worktree, f));
  });
  return own.length ? `it holds files git ignores, which are on no branch (${own[0]}${own.length > 1 ? ` and ${own.length - 1} more` : ''})` : null;
}

/** The work folder a terminal log was written for, read from Poof's own header. */
function loggedFolder(file: string): string | undefined {
  const head = Buffer.alloc(HEADER_BYTES);
  const fd = fs.openSync(file, 'r');
  let text: string;
  try { text = head.toString('utf8', 0, fs.readSync(fd, head, 0, HEADER_BYTES, 0)); } finally { fs.closeSync(fd); }
  if (!text.split('\n', 1)[0].includes(LOG_HEADER)) return undefined;
  return /^\[[^\]\n]*\] Project Path: (.+?)\r?$/m.exec(text)?.[1];
}

function removeLogs(dir: string, folders: ReadonlySet<string>, before: number, report: CleanupReport): void {
  if (!folders.size || !fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    // A plain file right in the log folder: a folder or a link is never followed.
    if (!e.isFile() || !LOG_NAME.test(e.name)) continue;
    const file = path.join(dir, e.name);
    try {
      if (!(fs.statSync(file).mtimeMs < before)) continue;
      const folder = loggedFolder(file);
      if (!folder || !folders.has(path.resolve(folder))) continue;
      fs.unlinkSync(file);
      report.logs.push(file);
    } catch (err) {
      logger.warn(`[dispatch] the old log ${file} stays: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

export async function cleanEndedThoughts(over: Partial<CleanupDeps> = {}): Promise<CleanupReport> {
  const deps: CleanupDeps = {
    listGameIds: () => [...BUILT_IN_GAME_IDS, ...listRegisteredGames().map((e) => e.id)],
    listEnded: (g) => listEndedThoughts(g),
    thoughtPaths: (g) => thoughtPathsFor(g),
    git: runGit,
    logDir: () => dispatchLogDir(),
    now: () => Date.now(),
    ...over,
  };
  const report: CleanupReport = { removed: [], kept: [], logs: [] };
  const before = deps.now() - UI_TIMEOUTS.thoughtKeepEnded;
  const logged = new Set<string>();
  const keep = (at: string, why: string) => {
    report.kept.push({ path: at, why });
    logger.warn(`[dispatch] an old thought's work folder stays, ${why}: ${at}`);
  };
  for (const gameId of deps.listGameIds()) {
    try {
      // A thought whose session is still on record may have it running: nothing of it is touched.
      const old = deps.listEnded(gameId).filter((t) => THOUGHT_ID.test(t.id) && !t.process && Date.parse(t.endedAt) <= before);
      if (!old.length) continue;
      for (const t of old) if (t.worktree) logged.add(path.resolve(t.worktree));
      const paths = await deps.thoughtPaths(gameId);
      if (!paths.ok) continue; // the game's folder is not there: its thoughts' folders are not touched
      for (const t of old) {
        const worktree = thoughtWorktreePath(paths.data, t.id);
        if (!fs.existsSync(worktree)) continue;
        try {
          const why = await whyKept(paths.data, worktree, t.id, deps.git);
          if (why) { keep(worktree, why); continue; }
          const removed = await removeThoughtWorktree(paths.data, worktree, deps.git);
          if (removed.ok) report.removed.push(worktree); else keep(worktree, removed.error);
        } catch (err) {
          keep(worktree, err instanceof Error ? err.message : String(err));
        }
      }
    } catch (err) {
      logger.warn(`[dispatch] the old thoughts of ${gameId} were not cleared: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  try { removeLogs(deps.logDir(), logged, before, report); } catch (err) {
    logger.warn(`[dispatch] old thought logs were not cleared: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (report.removed.length || report.logs.length) {
    logger.info(`[dispatch] cleared ${report.removed.length} old work folder(s) and ${report.logs.length} log(s)`);
  }
  return report;
}
