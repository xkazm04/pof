/**
 * Server-only: what changed in a game, as the history of its own folder (git) says it: the room "What changed". It needs no
 * agent, no engine and no setting, so a game nobody has reported on shows it too. Git is only asked to read.
 *
 * The figure on the plan is every change so far, because a figure that falls reads as a loss there; the last 30 days stand
 * beside it. A folder with no history, or one that holds nothing of this game, has no such room. A history that can not be read says so.
 *
 * An answer is kept while the checkout stands on the same commit, for one day at most (the 30 days move on); that git did
 * not answer is kept for the hour. A route asks first (`primeHistory`, which does not hold the server); `historyOf` asks by
 * itself only for what was not.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { FloorL0Area, FloorL1 } from '@/lib/floor/types';
import { mediaKind, type MediaKind } from '@/lib/floor/mediaKind';
import { gameRootFor } from '@/lib/games/gameRoot';
import { runLater, runNow, type Step } from './combat/gitAsk';
import { repoOf, type Repo } from './combat/history';
import { dayWords, tally, trunc } from './derive';
import { dependOnFile, fileStamp } from './deps';
import type { FloorGame } from './game';

export const HISTORY_ROOM = 'game-history';
export const WINDOW_DAYS = 30;
/** The newest changes the room lists by name. */
const LISTED = 20;
const LABEL = 'What changed', SOURCE = 'the history (git) of the game\u2019s own folder';
const UNREAD = 'Git did not answer for the game\u2019s folder, so what changed is not known';

interface Change { at: string; what: string }
interface Files { added: number; changed: number; removed: number; moved: number; addedKinds: Partial<Record<MediaKind, number>> }

export interface GameHistory {
  /** Every change so far, and those of the window; merges are left out of both. */
  total: number;
  recent: number;
  /** The newest changes, the newest first; never empty. */
  latest: Change[];
  /** The files as they are now against how they were when the window began. Absent when that state is not in this copy. */
  files?: Files;
  /** The copy holds only the newest part of the history. */
  cut: boolean;
}
type Told = GameHistory | 'none' | 'unread';

const read = (file: string): string => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

/** The files that move when the checkout stands on another commit (a worktree shares its branches with the main one). */
function headFiles({ gitDir }: Repo): string[] {
  const common = path.resolve(gitDir, read(path.join(gitDir, 'commondir')).trim() || '.');
  const branch = /^ref:\s*(\S+)/.exec(read(path.join(gitDir, 'HEAD')))?.[1];
  return [path.join(gitDir, 'HEAD'), ...(branch ? [path.join(common, branch)] : []), path.join(common, 'packed-refs'), path.join(common, 'reftable', 'tables.list')];
}

const allNew = (names: readonly string[]): Files => ({ added: names.length, changed: 0, removed: 0, moved: 0, addedKinds: tally(names, mediaKind) });

function filesOf(diff: string): Files {
  const out = { changed: 0, removed: 0, moved: 0 }, added: string[] = [];
  const t = diff.split('\0');
  for (let i = 0; i + 1 < t.length;) {
    // A moved file is followed by its old and its new name.
    const kind = t[i][0], moved = kind === 'R';
    if (moved) out.moved++; else if (kind === 'A') added.push(t[i + 1]); else if (kind === 'D') out.removed++; else out.changed++;
    i += moved ? 3 : 2;
  }
  return { ...allNew(added), ...out };
}

/** `scope`: only what lies in the game's folder, when that is a folder inside a larger checkout. */
function* ask(since: string, scope: readonly string[], cut: boolean): Generator<Step, GameHistory | 'none', string> {
  if (!(yield { args: ['rev-list', '--all', '--max-count=1'] }).trim()) return 'none';
  const count = (more: string[]): Step => ({ args: ['rev-list', '--count', '--no-merges', ...more, 'HEAD', ...scope] });
  const total = Number(yield count([]));
  if (!total) return 'none';
  const recent = Number(yield count([`--since=${since}`]));
  const latest = (yield { args: ['log', '--no-merges', `--max-count=${LISTED}`, '--format=%cI%x09%s', ...scope] }).split('\n').filter(Boolean).map((line): Change => {
    const tab = line.indexOf('\t');
    return { at: new Date(line.slice(0, tab)).toISOString(), what: trunc(line.slice(tab + 1), 200) ?? 'No words' };
  });
  // The main line only: a branch merged since then was not part of the game yet.
  const before = (yield { args: ['rev-list', '--first-parent', '--max-count=1', `--before=${since}`, 'HEAD'] }).trim();
  const files = before ? filesOf(yield { args: ['diff', '--no-ext-diff', '--relative', '--find-renames=100%', '--name-status', '-z', before, 'HEAD'] })
    : cut ? undefined : allNew((yield { args: ['ls-tree', '-r', '--name-only', '-z', 'HEAD'] }).split('\0').filter(Boolean));
  return { total, recent, latest, ...(files ? { files } : {}), cut };
}

const kept = new Map<string, { stamp: string; told: Told }>();
const MAX_GAMES = 16;

function look(root: string, now: Date) {
  const repo = repoOf(root);
  if (!repo) return undefined;
  const since = `${new Date(now.getTime() - WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10)}T00:00:00Z`;
  const watched = headFiles(repo), cut = fs.existsSync(path.join(repo.gitDir, 'shallow'));
  const scope = path.relative(repo.top, path.resolve(root)) ? ['--', '.'] : [];
  return { watched, stamp: [since, ...watched.map(fileStamp)].join('|'), steps: () => ask(since, scope, cut) };
}

/** What is known of the folder as it stands now. */
function known(root: string, stamp: string, now: Date): Told | undefined {
  const had = kept.get(root);
  return had && (had.stamp === stamp || had.stamp === forNow(stamp, now)) ? had.told : undefined;
}
const forNow = (stamp: string, now: Date): string => `${stamp}|${Math.floor(now.getTime() / 3_600_000)}`;

function keep(root: string, stamp: string, told: Told): Told {
  kept.delete(root);
  kept.set(root, { stamp, told });
  if (kept.size > MAX_GAMES) kept.delete([...kept.keys()][0]);
  return told;
}

/** The questions under way, so that the reads of one page share an answer. */
const asking = new Map<string, Promise<unknown>>();

/** Ask git before a page is built, without holding the server; a failure is kept too, or `historyOf` would wait for it again. */
export async function primeHistory(gameId: string, now: Date): Promise<void> {
  const root = gameRootFor(gameId), at = root ? look(root, now) : undefined;
  if (!root || !at || known(root, at.stamp, now)) return;
  const under = asking.get(root) ?? runLater(root, at.steps())
    .then((told) => keep(root, at.stamp, told), () => keep(root, forNow(at.stamp, now), 'unread')).finally(() => asking.delete(root));
  asking.set(root, under);
  await under;
}

export function historyOf(game: FloorGame): Told {
  if (!game.root) return 'none';
  const at = look(game.root, game.now);
  // The history can begin later, with the folder registered long before.
  if (!at) { dependOnFile(path.join(game.root, '.git')); return 'none'; }
  for (const f of at.watched) dependOnFile(f);
  const had = known(game.root, at.stamp, game.now);
  if (had) return had;
  try { return keep(game.root, at.stamp, runNow(game.root, at.steps())); } catch { return keep(game.root, forNow(at.stamp, game.now), 'unread'); }
}

/** The newest changes, a list for each day; two of a day with the same words are one line. */
function byDay(latest: readonly Change[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const c of latest) { const day = dayWords(c.at); out.set(day, (out.get(day) ?? new Set()).add(c.what)); }
  return out;
}

export function historyArea(game: FloorGame): FloorL0Area[] {
  const h = historyOf(game);
  if (h === 'none') return [];
  // Small whatever the figure: how much was changed is not how much there is.
  const area = { id: HISTORY_ROOM, group: 'core', label: LABEL, symbol: 'crafting', size: 'S' as const, source: SOURCE };
  if (h === 'unread') return [{ ...area, state: 'no-source', metrics: [], note: UNREAD }];
  return [{
    ...area, state: h.cut ? 'partial' : 'measured',
    metrics: [{ label: 'changes', value: h.total }, { label: `in the last ${WINDOW_DAYS} days`, value: h.recent }],
    note: `${h.cut ? 'Only the newest part of the history is in this folder; ' : ''}Last change ${dayWords(h.latest[0].at)}: ${h.latest[0].what}`,
  }];
}

const KIND_WORDS: Readonly<Record<MediaKind, readonly [string, string]>> = {
  picture: ['picture', 'pictures'], sound: ['sound', 'sounds'], video: ['video', 'videos'], model: ['3D model', '3D models'], file: ['other file', 'other files'],
};

export function historyCollection(game: FloorGame, title = LABEL): FloorL1 | null {
  const h = historyOf(game);
  if (typeof h === 'string') return null;
  const fact = (label: string, value: number | string) => ({ label, value, source: SOURCE });
  const kinds = Object.entries(KIND_WORDS).flatMap(([k, [one, many]]) => { const n = h.files?.addedKinds[k as MediaKind]; return n ? [`${n.toLocaleString('en-US')} ${n === 1 ? one : many}`] : []; });
  return {
    gameId: game.id, node: HISTORY_ROOM, title, real: true, kindHint: 'info', rows: [], facets: [],
    source: 'The history (git) of the game\u2019s own folder, read by Poof. No agent reported it.',
    ...(h.cut ? { partial: 'Only the newest part of the history is in this folder.' } : {}),
    note: `A change is one saved step of the game\u2019s folder (a commit); merges are not counted, and work not saved there yet is not seen. The room lists the newest ${LISTED}, in the words of who made them. New, changed and removed compare the files now with the files of ${WINDOW_DAYS} days ago.`,
    facts: [
      fact('last change', dayWords(h.latest[0].at)), fact(`changes in the last ${WINDOW_DAYS} days`, h.recent), fact('changes so far', h.total),
      ...(h.files ? [fact(`new files in ${WINDOW_DAYS} days`, h.files.added), fact(`changed files in ${WINDOW_DAYS} days`, h.files.changed), fact(`removed files in ${WINDOW_DAYS} days`, h.files.removed), ...(h.files.moved ? [fact(`moved files in ${WINDOW_DAYS} days`, h.files.moved)] : [])] : []),
    ],
    lists: [
      ...[...byDay(h.latest)].map(([day, items]) => ({ title: `Changes of ${day}`, items: [...items], source: SOURCE })),
      ...(kinds.length ? [{ title: `The new files of ${WINDOW_DAYS} days, by kind`, items: kinds, source: SOURCE }] : []),
    ],
  };
}
