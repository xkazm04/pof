/**
 * Server-only (fs + git): the checks a game ran on itself, one result file each in its evidence folder. The verdict on one
 * file is `readGameEvidence`'s; this lists the files and says which version of the game each result is about.
 *
 *  - A file is a check when it names an evidence format near its start. The folder holds other output of the game's tools
 *    (telemetry, captures), which is not Poof's business.
 *  - The game's folder says which game it is: a file that names another game is not read as a result of this one.
 *  - A pass that does not say what it counted, or counted nothing, is no pass: it is `unverifiable`.
 *  - A failure stands until the same check passes, also when the game has moved on, as it does for a decision's check
 *    (`game-status/proof.ts`). An older pass says nothing about the game as it is now.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { EVIDENCE_DIR, evidenceDirOf, type Evidence } from '@pof-std/contracts';
import { isInside } from '@/lib/decision-studio/fileArea';
import { decodeLaneText } from '@/lib/games/laneJson';
import { readGameManifestAt } from '@/lib/games/registered/gameFolder';
import { commitNamesHead, EVIDENCE_MAX_BYTES, EVIDENCE_START_BYTES, evidenceFails, gitHeadOf, namesEvidence, readGameEvidence, uncounted } from './readEvidence';

export interface GameCheck {
  /** The file's name without `.json`: `unit-tests`. */
  kind: string;
  /** Relative to the game's folder, with `/`. */
  file: string;
  /** Absent = the file can not be read as a result. `why` says why, and why a result is `unverifiable`. */
  result?: 'passed' | 'failed' | 'unverifiable';
  why?: string;
  /**
   * Which version of the game it ran on: the commit the folder is at (`now`), one it has moved on from (`older`), one that is
   * not in its history (`elsewhere`), or nobody can say (`unknown`: no git, or the commit is not in this copy).
   */
  on?: 'now' | 'older' | 'elsewhere' | 'unknown';
  /** Commits made since, for `older`. */
  behind?: number;
  commit?: string;
  at?: string;
  /** The check's own sentence about its result. */
  said?: string;
  counts?: Evidence['counts'];
}

export interface GameChecksDeps {
  headOf?: (root: string) => string | null;
  /** Told of every file and folder this looked at, before it is read. */
  looked?: (abs: string) => void;
  /** Git did not answer in time: what is said to be unknown may be known at the next read. */
  unanswered?: () => void;
  /** `git rev-list` in the game's folder: its output, or undefined when git does not know the commit. Throws when git gives no answer. */
  count?: (root: string, range: string) => string | undefined;
}

const KIND_FILE = /^([a-z0-9]+(?:-[a-z0-9]+)*)\.json$/;
const GIT_MS = 8000;

/** The text of a result file; undefined when the file names no evidence format; null when it is there and can not be opened. */
function textOf(abs: string): string | undefined | null {
  let fd: number | undefined;
  try {
    fd = fs.openSync(abs, 'r');
    const { size } = fs.fstatSync(fd), head = Buffer.alloc(Math.min(size, EVIDENCE_START_BYTES));
    fs.readSync(fd, head, 0, head.length, 0);
    if (!namesEvidence(decodeLaneText(head))) return undefined;
    return size > EVIDENCE_MAX_BYTES ? null : decodeLaneText(fs.readFileSync(abs));
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function countCommits(root: string, range: string): string | undefined {
  try {
    return execFileSync('git', ['--no-optional-locks', '-C', root, 'rev-list', '--left-right', '--count', range], { encoding: 'utf8', timeout: GIT_MS, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    // An exit code is git's own answer: it does not hold that commit. A run that was ended has none.
    if (e instanceof Error && 'status' in e && typeof e.status === 'number') return undefined;
    throw e;
  }
}

type Apart = { on: 'older' | 'elsewhere'; behind?: number };
/** Two commits never change how far they are apart, so an answer is kept for good; that there was none is not. */
const apart = new Map<string, Apart>();

/** How `commit` stands to `head`, or undefined when this copy of the game does not hold it. The contract allows only hex in `commit`. */
function distance(root: string, commit: string, head: string, count: NonNullable<GameChecksDeps['count']>): Apart | undefined {
  const key = `${root}\u0000${commit}\u0000${head}`, had = apart.get(key);
  if (had) return had;
  const [own, since] = (count(root, `${commit}...${head}`) ?? '').trim().split(/\s+/).map(Number);
  if (!Number.isInteger(own) || !Number.isInteger(since)) return undefined;
  const said: Apart = own === 0 ? { on: 'older', behind: since } : { on: 'elsewhere' };
  if (apart.size > 500) apart.clear();
  apart.set(key, said);
  return said;
}

/** Worst first: what failed, what can not be read, what shows no pass, what is not about this version, what passed on it. */
const rank = (c: GameCheck) => (c.result === 'failed' ? 0 : !c.result ? 1 : c.result === 'unverifiable' ? 2 : c.on === 'now' ? 4 : 3);

/** Every check result in the game's evidence folder, worst first. Never throws; a game without the folder has none. */
export function readGameChecks(root: string, gameIds: readonly string[], deps: GameChecksDeps = {}): GameCheck[] {
  const looked = deps.looked ?? (() => undefined);
  looked(path.join(root, 'pof.game.json'));
  const manifest = readGameManifestAt(root), dir = manifest.ok ? evidenceDirOf(manifest.data) : EVIDENCE_DIR;
  const ids = manifest.ok ? [...gameIds, manifest.data.id] : gameIds, folder = path.join(root, ...dir.split('/'));
  looked(folder);
  let names: string[];
  try {
    names = fs.readdirSync(folder);
    // A folder that is a link out of the game is not the game's.
    if (!isInside(fs.realpathSync(root), fs.realpathSync(folder))) return [];
  } catch { return []; }

  const found = names.flatMap((name) => {
    const kind = KIND_FILE.exec(name)?.[1];
    if (!kind) return [];
    const abs = path.join(folder, name);
    looked(abs);
    const text = textOf(abs);
    return text === undefined ? [] : [{ kind, text, file: `${dir}/${name}` }];
  });
  if (!found.length) return [];

  const head = (deps.headOf ?? gitHeadOf)(root);
  /** Asked for each file until git once gives no answer: a page never waits for that twice. */
  let silent = false;
  const versionOf = (commit: string): Pick<GameCheck, 'on' | 'behind'> => {
    if (head && commitNamesHead(commit, head)) return { on: 'now' };
    if (!head || silent) return { on: 'unknown' };
    try {
      return distance(root, commit, head, deps.count ?? countCommits) ?? { on: 'unknown' };
    } catch {
      silent = true;
      deps.unanswered?.();
      return { on: 'unknown' };
    }
  };
  return found.map(({ kind, text, file }): GameCheck => {
    if (text === null) return { kind, file, why: 'The file could not be opened, or it is too large to be a result.' };
    const read = readGameEvidence(root, kind, { gameId: ids, evidenceDir: dir, headOf: () => head, readFile: () => text });
    const e = read.evidence;
    // The reason starts with the file's place on this disk, which `file` says already.
    if (!e) return { kind, file, why: (read.reason ?? read.detail).replace(/^.*?\.json: /, '') };
    const nothing = evidenceFails(e) ? undefined : uncounted(e);
    return { kind, file, result: evidenceFails(e) ? 'failed' : nothing ? 'unverifiable' : 'passed', ...(nothing ? { why: `The result ${nothing}, so it shows no pass.` } : {}), ...versionOf(e.commit), commit: e.commit.slice(0, 7), at: e.builtAt, ...(e.summary ? { said: e.summary } : {}), ...(e.counts ? { counts: e.counts } : {}) };
  }).sort((a, b) => rank(a) - rank(b) || a.kind.localeCompare(b.kind));
}
