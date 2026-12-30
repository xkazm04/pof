/**
 * A thought's matter as the Hall draws it, read from what `buildOperations` sends (and, for a variant choice made in
 * the Decision Studio, from that exploration's newest round). Pure and client-safe.
 */
import type { Entry } from './docket';
import { arr, at, atArr, atNum, atStr, bool } from './json';

export interface ThoughtChoice { id: string; label: string; text?: string; image?: string; noPicture?: boolean }
export interface ThoughtItemView {
  id: string; label: string; type: string; text?: string; image?: string; noPicture?: boolean; audio?: string; files: string[];
  /** Variants to pick one of; `needsPick` also without them, when they can not be read here. */
  choices: ThoughtChoice[]; needsPick: boolean; picked?: string;
}
export interface ThoughtPartView { index: number; title: string; gate?: string; state: string; note?: string; applyFailed?: string; items: ThoughtItemView[] }
/** The commands the owner's next click leads to; `commands` absent when they can not be read. */
export interface ThoughtRuns {
  move: 'approve' | 'resume'; fit: boolean; worker: 'session' | 'poof'; tell: boolean; branch?: string;
  commands?: string[]; mark?: string;
}
export interface ThoughtView {
  runs?: ThoughtRuns;
  id: string; state: string; live: boolean; partIndex: number; worker: 'session' | 'poof'; branch?: string;
  /** While it is worked: since when, and what its worker said last. */
  now?: { since?: string; note?: string; at?: string };
  canSendBack: boolean; noteMax: number; unread: boolean; tellAgain: boolean; parts: ThoughtPartView[]; current?: ThoughtPartView;
}

export const isThought = (e: Entry) => e.op?.kind === 'thought-recipe';
export const WORKER_WORD = { session: 'your own session', poof: "Poof's agent" } as const;

/** A file the thought made, served from its worktree until the merge. With its stamp, a replaced file is a new address. */
const fileUrl = (e: Entry, path: string | undefined, stamp: string | undefined) => {
  if (!path) return undefined;
  const [game, , thought] = e.id.split(':');
  return `/api/games/${encodeURIComponent(game)}/thoughts/${encodeURIComponent(thought)}/file?path=${encodeURIComponent(path)}${stamp ? `&v=${encodeURIComponent(stamp)}` : ''}`;
};

/** A thought file's address, or the game path of an asset (drawn through the game's media route). */
const pictureOf = (e: Entry, v: unknown) => ({ image: fileUrl(e, atStr(v, 'image'), atStr(v, 'imageStamp')) ?? atStr(v, 'gameImage'), noPicture: bool(at(v, 'noPicture')) });

function itemOf(e: Entry, i: unknown): ThoughtItemView {
  const own = atArr(i, 'variants');
  const exploration = atStr(i, 'explorationId');
  const choices: ThoughtChoice[] = own.length
    ? own.map((v) => ({ id: atStr(v, 'id') ?? '', label: atStr(v, 'label') ?? '', text: atStr(v, 'text'), ...pictureOf(e, v) }))
    : (e.studies?.[exploration ?? ''] ?? []).map((v) => ({ id: v.id, label: v.label, text: v.summary, image: v.cover?.path }));
  return {
    id: atStr(i, 'id') ?? '', label: atStr(i, 'label') ?? '', type: atStr(i, 'type') ?? 'text', text: atStr(i, 'text'),
    ...pictureOf(e, i), audio: fileUrl(e, atStr(i, 'audio'), atStr(i, 'audioStamp')),
    files: atArr(i, 'files').filter((f): f is string => typeof f === 'string'),
    choices, needsPick: own.length > 0 || !!exploration, picked: atStr(i, 'picked'),
  };
}

function runsOf(v: unknown, worker: 'session' | 'poof', tell: boolean): ThoughtRuns | undefined {
  const move = atStr(v, 'move');
  if (move !== 'approve' && move !== 'resume') return undefined;
  const list = at(v, 'commands');
  return {
    move, fit: bool(at(v, 'fit')) ?? false, worker, tell, branch: atStr(v, 'branch'), mark: atStr(v, 'mark'),
    commands: Array.isArray(list) ? list.filter((c): c is string => typeof c === 'string') : undefined,
  };
}

export function thoughtView(e: Entry): ThoughtView {
  const op = e.op;
  const live = atArr(op, 'parts');
  // The staged model keeps the parts inside the recipe; the live read sends them beside it.
  const parts: ThoughtPartView[] = (live.length ? live : arr(at(at(op, 'recipe'), 'parts'))).map((p, n) => ({
    index: atNum(p, 'index') ?? n, title: atStr(p, 'title') ?? `Part ${n + 1}`, gate: atStr(p, 'gate'), state: atStr(p, 'state') ?? '',
    note: atStr(p, 'note'), applyFailed: atStr(p, 'applyFailed'), items: atArr(p, 'items').map((i) => itemOf(e, i)),
  }));
  const partIndex = atNum(op, 'partIndex') ?? 0;
  const now = at(op, 'now');
  const worker = atStr(op, 'worker') === 'session' ? 'session' : 'poof';
  return {
    runs: runsOf(at(op, 'runs'), worker, bool(at(op, 'tellAgain')) ?? false),
    id: e.id.slice(e.id.lastIndexOf(':') + 1), state: String(op?.status ?? ''), live: !!op?.open, partIndex,
    worker, branch: atStr(op, 'branch'),
    now: now ? { since: atStr(now, 'since'), note: atStr(now, 'note'), at: atStr(now, 'at') } : undefined,
    unread: bool(at(op, 'unread')) ?? false, tellAgain: bool(at(op, 'tellAgain')) ?? false, canSendBack: bool(at(op, 'canSendBack')) ?? false, noteMax: atNum(op, 'noteMax') ?? 2000,
    parts, current: parts.find((p) => p.index === partIndex),
  };
}

/** The id of one choice on the page: an item id holds no "/". */
export const choiceId = (itemId: string, variantId: string) => `${itemId}/${variantId}`;

/** The choices 1-9 take, in screen order; only a part waiting for review is picked on. */
export function thoughtPickOrder(e: Entry): string[] {
  const t = thoughtView(e);
  return t.state === 'review' ? (t.current?.items ?? []).flatMap((i) => i.choices.map((c) => choiceId(i.id, c.id))) : [];
}

/** What the owner is looking at: a change here means an Enter was meant for the words before. */
export function thoughtSeen(e: Entry | undefined): string | undefined {
  if (!e || !isThought(e)) return undefined;
  const t = thoughtView(e);
  const items = t.current?.items ?? [];
  return items.length || t.runs ? JSON.stringify([t.partIndex, items.map((i) => ({ ...i, picked: undefined })), t.runs?.mark]) : undefined;
}
