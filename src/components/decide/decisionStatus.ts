/**
 * Who a decision is waiting on, derived from data only. Pure.
 *
 *  - `answered`: picked (or confirmed through the Studio); `deferred`: the pick is a "decide later" option, the
 *    exploration is parked, or the agent's latest reply defers it with no round after that reply;
 *  - `generating`: a council run for this exploration is running;
 *  - `with-agent`: the owner's note (a pending request) is with the agent;
 *  - `new-round`: the newest round is unseen AND the owner had already looked or submitted before it landed;
 *  - `waiting-on-you`: everything else that is exploring (the latest round seen, or never answered).
 *
 * The page steps only through `waiting-on-you` and `new-round` (see `isStep`).
 */
import type { Exploration, Round } from '@/lib/decision-studio/types';
import type { StudioCouncilRunRow, StudioRequestRow } from './api';
import type { RosterRow, SeenMap } from './rosterModel';

export type DecisionStatusKind = 'waiting-on-you' | 'new-round' | 'with-agent' | 'generating' | 'answered' | 'deferred';

export interface DecisionStatus {
  kind: DecisionStatusKind;
  /** The newest pending request (the owner's note the agent has). */
  pending?: StudioRequestRow;
  /** The running council run. */
  run?: StudioCouncilRunRow;
  /** The agent's reply: the exploration's latest request, when it is settled and carries a note. */
  reply?: StudioRequestRow;
  /** The newest round. */
  newest?: Round;
  /** The pick, when answered or deferred by a pick. */
  picked?: { label: string; round: number; summary: string; at: string };
}

export interface StatusInput {
  exploration: Exploration;
  /** Requests known to the page (pending + recent), any order, any exploration. */
  requests: readonly StudioRequestRow[];
  councilRuns: readonly StudioCouncilRunRow[];
  /** The highest round number the owner has opened (0 = never). */
  seenRound: number;
  /** When this browser last submitted on this exploration (ISO). */
  lastSubmitAt?: string;
}

/** A "decide later" option: the answer itself defers the decision. */
const DEFER_RE = /^\s*(?:(?:decide|answer|settle|choose|pick)\s+(?:this\s+|it\s+)?later\b|defer(?:red)?\b|not\s+now\b)/i;
export const isDeferText = (s: string | undefined): boolean => !!s && DEFER_RE.test(s);

export const STEP_KINDS: ReadonlySet<DecisionStatusKind> = new Set(['waiting-on-you', 'new-round']);
export const isStep = (s: DecisionStatus | undefined): boolean => !!s && STEP_KINDS.has(s.kind);
/** Waiting on the agent or the council, not on the owner. */
export const isWithAgent = (s: DecisionStatus | undefined): boolean => !!s && (s.kind === 'with-agent' || s.kind === 'generating');

const later = (a: string | undefined, b: string | undefined) => (a ?? '') > (b ?? '');

export function decisionStatus({ exploration: ex, requests, councilRuns, seenRound, lastSubmitAt }: StatusInput): DecisionStatus {
  const newest = ex.rounds.reduce<Round | undefined>((m, r) => (!m || r.n > m.n ? r : m), undefined);
  const mine = requests.filter((q) => q.explorationId === ex.id).sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  const latest = mine.at(-1);
  const reply = latest && latest.state !== 'pending' && latest.note ? latest : undefined;
  const base = { ...(newest ? { newest } : {}), ...(reply ? { reply } : {}) };

  if (ex.state === 'picked') {
    let picked: DecisionStatus['picked'];
    for (const r of ex.rounds) {
      const v = r.variants.find((x) => x.id === ex.pickedVariantId);
      if (v) picked = { label: v.label, round: r.n, summary: v.summary, at: ex.updatedAt };
    }
    return { kind: isDeferText(picked?.summary) ? 'deferred' : 'answered', ...base, ...(picked ? { picked } : {}) };
  }
  if (ex.state === 'parked') return { kind: 'deferred', ...base };

  const run = councilRuns.find((r) => r.explorationId === ex.id && r.state === 'running');
  if (run) return { kind: 'generating', ...base, run };
  const pending = [...mine].reverse().find((q) => q.state === 'pending');
  if (pending) return { kind: 'with-agent', ...base, pending };

  if (newest && newest.n > seenRound) {
    const ownerAt = [latest?.createdAt, lastSubmitAt].reduce<string | undefined>((m, t) => (later(t, m) ? t : m), undefined);
    if (seenRound > 0 || (ownerAt && later(newest.createdAt, ownerAt))) return { kind: 'new-round', ...base };
  }
  // The agent answered the owner's note by deferring it, and no round came after that reply.
  if (reply && reply.state === 'done' && isDeferText(reply.note) && !(newest && later(newest.createdAt, reply.createdAt))) {
    return { kind: 'deferred', ...base };
  }
  return { kind: 'waiting-on-you', ...base };
}

/** The page's requests: the pending list merged with `recentRequests` (the latter wins: it carries `settledAt`). */
export function mergeRequests(pending: readonly StudioRequestRow[], recent: readonly StudioRequestRow[] = []): StudioRequestRow[] {
  const byId = new Map<string, StudioRequestRow>();
  for (const q of pending) byId.set(q.id, q);
  for (const q of recent) byId.set(q.id, q);
  return [...byId.values()];
}

/**
 * Every explored row's status, by dimension. `seenOverride` pins one exploration's seen round (the page freezes the
 * open decision's value from before it was opened, so its "new round" banner does not vanish on sight).
 */
export function statusesFor(
  rows: readonly RosterRow[],
  data: { requests: readonly StudioRequestRow[]; recentRequests?: readonly StudioRequestRow[]; councilRuns: readonly StudioCouncilRunRow[] },
  seen: SeenMap,
  submits: Readonly<Record<string, string>> = {},
  seenOverride?: { exId: string; n: number },
): Record<string, DecisionStatus> {
  const requests = mergeRequests(data.requests, data.recentRequests);
  const out: Record<string, DecisionStatus> = {};
  for (const r of rows) {
    const ex = r.exploration;
    if (!ex) continue;
    const seenRound = seenOverride?.exId === ex.id ? seenOverride.n : (seen[ex.id] ?? 0);
    out[r.dimension] = decisionStatus({ exploration: ex, requests, councilRuns: data.councilRuns, seenRound, lastSubmitAt: submits[ex.id] });
  }
  return out;
}

/** How many decisions sit with the agent or the council. */
export const withAgentCount = (statuses: Record<string, DecisionStatus>): number => Object.values(statuses).filter(isWithAgent).length;

/** Glyph + word + tone per status (colour-blind safe: the glyph and the word carry it). */
export const STATUS_MARK: Record<DecisionStatusKind, { glyph: string; word: string; tone: 'accent' | 'ok' | 'muted' | 'agent' }> = {
  'waiting-on-you': { glyph: '●', word: 'waiting on you', tone: 'accent' },
  'new-round': { glyph: '✦', word: 'new round', tone: 'accent' },
  'with-agent': { glyph: '⇢', word: 'with your agent', tone: 'agent' },
  generating: { glyph: '◐', word: 'generating', tone: 'agent' },
  answered: { glyph: '◆', word: 'answered', tone: 'ok' },
  deferred: { glyph: '‖', word: 'decide later', tone: 'muted' },
};

/** The popover's order of status groups. */
export const STATUS_ORDER: readonly DecisionStatusKind[] = ['new-round', 'waiting-on-you', 'with-agent', 'generating', 'deferred', 'answered'];

/** "16:16" in the owner's local time ('' for an unreadable time). */
export function clock(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const clip = (s: string, n: number) => {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1).trimEnd()}…` : one;
};

/**
 * The stage banner's one line for a status (none for `waiting-on-you`). `progress` is the running council run's
 * finished / total outputs, when the page polls it.
 */
export function bannerText(s: DecisionStatus, progress?: { done: number; total: number }): string | null {
  switch (s.kind) {
    case 'with-agent': {
      const q = s.pending;
      return q ? `Your note "${clip(q.direction, 60)}" sent ${clock(q.createdAt)}; waiting for the next round` : 'Your note is with your agent';
    }
    case 'generating': {
      const n = (s.newest?.n ?? 0) + 1;
      const kind = s.newest?.variants[0]?.kind;
      const what = kind === 'image' ? 'images' : kind === 'spike' ? 'spikes' : 'options';
      return progress && progress.total > 0 ? `Round ${n}: ${progress.done} of ${progress.total} ${what} made` : `The council is making round ${n}`;
    }
    case 'answered':
      return s.picked ? `${s.picked.label}${s.picked.round !== s.newest?.n ? ` (round ${s.picked.round})` : ''}, picked ${clock(s.picked.at)}: ${clip(s.picked.summary, 90)}` : 'Answered';
    case 'deferred':
      return s.picked ? `You chose to decide later (${clock(s.picked.at)})` : s.reply?.note ? `Your agent set it aside: ${clip(s.reply.note, 110)}` : 'Set aside for now';
    case 'new-round': {
      const r = s.newest;
      return r ? `Round ${r.n} from your agent, ${r.variants.length} option${r.variants.length === 1 ? '' : 's'}` : 'A new round from your agent';
    }
    default:
      return null;
  }
}
