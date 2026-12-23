/**
 * Server-only: what the owner did in the Studio that the agent has not settled, for the one inbox read
 * (`GET /api/games/<id>/status/inbox`): requests (a new round, a note, the Floor Plan hand-off) and notices
 * (`./ownerNotices.ts`). Council preset runs are served by Poof and are not here. A read settles nothing.
 */
import type Database from 'better-sqlite3';
import { NOTICE_PREFIX, noticeWords, settleNotice } from './ownerNotices';
import { settleRequest, type StudioResult } from './studio';
import { getStudioDb, type ExplorationRow, type NoticeRow, type RequestRow } from './studioDb';

export type StudioWaitingKind = 'new-round' | 'note' | 'handoff' | 'set-aside' | 'taken-up' | 'feedback';

export interface OwnerMark { round: number; label: string; variantId: string; verdict: string; note?: string }

export interface StudioWaiting {
  id: string;
  kind: StudioWaitingKind;
  createdAt: string;
  explorationId?: string;
  dimension?: string;
  question?: string;
  /** The question's state now: a request on a question since picked or set aside wants no round. */
  state?: string;
  /** The owner's own words. */
  words?: string[];
  /** Words said with a change they have since undone (a reason to set aside, then taken up): history, not an ask. */
  earlier?: { note: string; when: 'set-aside' | 'taken-up' }[];
  /** A hand-off: what Poof asks the agent to do (not the owner's words). */
  direction?: string;
  /** The kind of round the owner asked for. */
  asked?: string;
  marks?: OwnerMark[];
}

type MarkRow = { id: string; label: string; verdict: string; note: string | null; n: number };

function marksOf(db: Database.Database, explorationId: string, only?: ReadonlySet<string>): OwnerMark[] {
  const rows = db.prepare(`SELECT v.id, v.label, v.verdict, v.note, r.n FROM studio_variants v JOIN studio_rounds r ON r.id = v.round_id
    WHERE r.exploration_id = ? ORDER BY r.n, v.position`).all(explorationId) as MarkRow[];
  return rows.filter((v) => (only ? only.has(v.id) : v.verdict !== 'none' || v.note))
    .map((v) => ({ round: v.n, label: v.label, variantId: v.id, verdict: v.verdict, ...(v.note ? { note: v.note } : {}) }));
}

function questionOf(db: Database.Database, explorationId: string) {
  const e = db.prepare('SELECT * FROM studio_explorations WHERE id = ?').get(explorationId) as ExplorationRow | undefined;
  return { explorationId, ...(e ? { dimension: e.dimension, question: e.question, state: e.state } : {}) };
}

/** Every unsettled Studio item of a game, oldest first. */
export function listStudioWaiting(gameId: string): StudioWaiting[] {
  const db = getStudioDb();
  const requests = db.prepare(`SELECT * FROM studio_requests WHERE game_id = ? AND state = 'pending' ORDER BY created_at, rowid`).all(gameId) as RequestRow[];
  const notices = db.prepare(`SELECT * FROM studio_notices WHERE game_id = ? AND state = 'pending' ORDER BY created_at, rowid`).all(gameId) as NoticeRow[];
  const noteOnly = db.prepare(`SELECT 1 FROM studio_notes WHERE exploration_id = ? AND created_at = ? AND with_kind = 'note' AND note = ?`);
  const items: StudioWaiting[] = requests.map((q) => {
    if (q.kind === 'handoff') return { id: q.id, kind: 'handoff', createdAt: q.created_at, direction: q.direction };
    const marks = marksOf(db, q.exploration_id);
    return {
      id: q.id, kind: noteOnly.get(q.exploration_id, q.created_at, q.direction) ? 'note' : 'new-round', createdAt: q.created_at,
      ...questionOf(db, q.exploration_id), words: [q.direction], ...(q.kind ? { asked: q.kind } : {}), ...(marks.length ? { marks } : {}),
    };
  });
  for (const n of notices) {
    const said = noticeWords(n);
    const undone = (w: { with: string | null }) => w.with !== null && w.with !== n.change;
    const words = said.filter((w) => !undone(w)).map((w) => w.note);
    const earlier = said.filter(undone).map((w) => ({ note: w.note, when: w.with === 'parked' ? 'set-aside' as const : 'taken-up' as const }));
    const marks = marksOf(db, n.exploration_id, new Set(JSON.parse(n.variant_ids) as string[]));
    items.push({
      id: n.id, kind: n.change === 'parked' ? 'set-aside' : n.change === 'resumed' ? 'taken-up' : 'feedback', createdAt: n.created_at,
      ...questionOf(db, n.exploration_id), ...(words.length ? { words } : {}), ...(earlier.length ? { earlier } : {}), ...(marks.length ? { marks } : {}),
    });
  }
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/**
 * The inbox's ack for a Studio item (`rq-` request, `nt-` notice): `applied` settles it done. Null for any other id
 * (a click). It only settles: nothing here writes an answer.
 */
export function settleStudioItem(
  gameId: string, b: { id: string; state: unknown; note?: unknown },
): StudioResult<{ id: string; state: 'applied' | 'failed' }> | null {
  const notice = b.id.startsWith(NOTICE_PREFIX);
  if (!notice && !b.id.startsWith('rq-')) return null;
  if (b.state !== 'applied' && b.state !== 'failed') return { ok: false, error: 'state must be applied or failed', status: 400 };
  if (b.note !== undefined && typeof b.note !== 'string') return { ok: false, error: 'note must be a string', status: 400 };
  const input = { id: b.id, state: b.state === 'applied' ? 'done' as const : 'failed' as const, ...(b.note ? { note: b.note as string } : {}) };
  const r = notice ? settleNotice(gameId, input) : settleRequest(gameId, input);
  return r.ok ? { ok: true, data: { id: b.id, state: b.state } } : r;
}
