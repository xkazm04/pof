/**
 * Server-only: the Studio board (tables `studio_cards`, `studio_ops`) behind the ONE validation door
 * (`boardDoor.ts`). Spark game-cockpit Phase B (WP-B1a); registry: reversible-screen-ops.
 *
 *  - Record precedes effect: every op writes its `studio_ops` row (with `before_json`, the card's full prior state,
 *    or null for a new card) and then its effect, in ONE transaction; an effect that throws leaves no op behind.
 *  - Undo is a HOST action (`applyOwnerControl({ action: 'undo' })`, never reachable from a tool): the newest
 *    not-undone op that touched a card is reverted from its `before_json` and marked undone. Undo keeps the card's
 *    CURRENT pin (pin is the owner's hand, not an op). A `ready` op names no card and is not undoable.
 *  - Stop (`restoreBeforeTurn`) reverts the assistant's ops of one turn, newest first; an op whose card the owner
 *    changed later in that turn is marked undone but not reverted (the owner's hand wins).
 *  - `order` stays dense (0..n-1); `focus` moves a card to 0 without changing the others' relative order;
 *    `highlight` toggles the marker only. Op lines are the host's words, built from the view and params.
 *  - Every applied op publishes a `board` event, every refusal a `refused` event (`studioEvents.ts`).
 */
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getGame, isGameId } from '@/lib/games/registry';
import { realBindings } from '@/lib/studio/board/bindings';
import { validateShow, validateThreadOp, type DoorBindings, type DoorRefused, type DoorVerdict } from '@/lib/studio/boardDoor';
import { getStudioDb } from '@/lib/studio/studioDb';
import { publishStudioEvent } from '@/lib/studio/studioEvents';
import { getThreadRow, type ThreadRow } from '@/lib/studio/threadStore';
import {
  STUDIO_MAX_OPS_PER_TURN, type StudioBoard, type StudioCard, type StudioOp, type StudioOpKind, type StudioOpResult,
  type StudioSpan, type StudioView,
} from '@/lib/studio/studioTypes';

export const BOARD_OPS_SHOWN = 30;

/** A card's full stored state (what `before_json`/`after_json` hold). */
type CardState = StudioCard & { removedAt?: string };

interface CardRow {
  id: string; view: string; params_json: string; title: string; caption: string | null; span: number; ord: number;
  pinned: number; highlighted: number; created_at: string; removed_at: string | null;
}
interface OpRow {
  id: number; kind: string; card_id: string | null; line: string; turn: number; by: string;
  before_json: string | null; at: string; undone_at: string | null;
}

const cardOf = (r: CardRow): CardState => ({
  id: r.id, view: r.view as StudioView, params: JSON.parse(r.params_json) as StudioCard['params'], title: r.title,
  ...(r.caption ? { caption: r.caption } : {}), span: r.span as StudioSpan, order: r.ord, pinned: r.pinned === 1,
  highlighted: r.highlighted === 1, createdAt: r.created_at, ...(r.removed_at ? { removedAt: r.removed_at } : {}),
});
const wire = (c: CardState): StudioCard => { const { removedAt: _r, ...card } = c; void _r; return card; };
const opOf = (r: OpRow): StudioOp => ({
  id: r.id, kind: r.kind as StudioOpKind, ...(r.card_id ? { cardId: r.card_id } : {}), line: r.line, turn: r.turn,
  by: r.by as StudioOp['by'], at: r.at, undone: r.undone_at !== null,
});

/** The effects an op performs, as an object so a test can make one fail (record-before-effect). */
export const effects = {
  putCard(db: Database.Database, threadId: number, c: CardState): void {
    db.prepare(`INSERT INTO studio_cards (id, thread_id, view, params_json, title, caption, span, ord, pinned, highlighted, created_at, removed_at)
      VALUES (@id, @threadId, @view, @params, @title, @caption, @span, @ord, @pinned, @highlighted, @createdAt, @removedAt)
      ON CONFLICT(id) DO UPDATE SET view=@view, params_json=@params, title=@title, caption=@caption, span=@span, ord=@ord,
        pinned=@pinned, highlighted=@highlighted, removed_at=@removedAt`).run({
      id: c.id, threadId, view: c.view, params: JSON.stringify(c.params), title: c.title, caption: c.caption ?? null,
      span: c.span, ord: c.order, pinned: c.pinned ? 1 : 0, highlighted: c.highlighted ? 1 : 0, createdAt: c.createdAt,
      removedAt: c.removedAt ?? null,
    });
  },
  /** Writes `ids` as the live board order 0..n-1. */
  setOrder(db: Database.Database, ids: readonly string[]): void {
    const st = db.prepare('UPDATE studio_cards SET ord = ? WHERE id = ?');
    ids.forEach((id, i) => st.run(i, id));
  },
};

function liveCards(db: Database.Database, threadId: number): CardState[] {
  return (db.prepare('SELECT * FROM studio_cards WHERE thread_id = ? AND removed_at IS NULL ORDER BY ord, created_at').all(threadId) as CardRow[]).map(cardOf);
}
function cardById(db: Database.Database, id: string): CardState | undefined {
  const r = db.prepare('SELECT * FROM studio_cards WHERE id = ?').get(id) as CardRow | undefined;
  return r ? cardOf(r) : undefined;
}
function assistantOpsInTurn(db: Database.Database, threadId: number, turn: number): number {
  return (db.prepare("SELECT COUNT(*) AS n FROM studio_ops WHERE thread_id = ? AND turn = ? AND by = 'assistant'").get(threadId, turn) as { n: number }).n;
}

function insertOp(db: Database.Database, t: ThreadRow, o: { kind: StudioOpKind; cardId?: string; line: string; by: StudioOp['by']; before: CardState | null; after: CardState | null }): StudioOp {
  const at = new Date().toISOString();
  const info = db.prepare(`INSERT INTO studio_ops (thread_id, kind, card_id, line, turn, by, before_json, after_json, at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(t.id, o.kind, o.cardId ?? null, o.line, t.turn, o.by,
    o.before ? JSON.stringify(o.before) : null, o.after ? JSON.stringify(o.after) : null, at);
  return { id: Number(info.lastInsertRowid), kind: o.kind, ...(o.cardId ? { cardId: o.cardId } : {}), line: o.line, turn: t.turn, by: o.by, at, undone: false };
}

/** Live order with `card` placed at `index` (clamped) among the others, which keep their relative order. */
function orderWith(db: Database.Database, threadId: number, cardId: string, index: number): string[] {
  const others = liveCards(db, threadId).filter((c) => c.id !== cardId).map((c) => c.id);
  others.splice(Math.max(0, Math.min(index, others.length)), 0, cardId);
  return others;
}

// ── Lines (host words, never the model's text) ──────────────────────────────────────────────────────────────

const quoted = (c: { title: string }) => `"${c.title}"`;

export function showLine(view: StudioView, p: Record<string, unknown>, kind: 'show' | 'ask' = 'show'): string {
  const s = (k: string) => String(p[k]);
  switch (view) {
    case 'ask': return kind === 'ask' ? `Asking you a question (${s('askId')}).` : `Showing the question ${s('askId')}.`;
    case 'art-round': return `Showing the art round ${s('round')}.`;
    case 'night-page': return s('night') === 'studio'
      ? `Showing the Studio page${p.lane ? `, ${s('lane')} lane` : ''}.`
      : `Showing the ${s('night')} night page${p.lane ? `, ${s('lane')} lane` : ''}.`;
    case 'lanes': return 'Showing the lanes.';
    case 'build-health': return `Showing build health${p.lane ? ` for the ${s('lane')} lane` : ''}.`;
    case 'decisions': return 'Showing the decisions board.';
    case 'where': return 'Showing where the game stands.';
    case 'entity-step': return `Showing the ${s('step')} step of ${s('entityId')} (${s('catalogId')}).`;
    case 'story-map': return 'Showing the campaign map.';
    case 'combat-lab': return 'Showing the combat lab.';
    case 'voice-cast': return `Showing voice casting for ${s('character')}.`;
    case 'doc': return `Showing the document ${s('path')}.`;
    case 'code': return `Showing ${s('path')}${p.focusLine ? ` at line ${s('focusLine')}` : ''}.`;
    case 'diff': return `Showing the change${p.path ? ` to ${s('path')}` : ''}${p.base ? ` against ${s('base')}` : ''}.`;
    case 'sim-chart': return `Running the ${s('sim')} simulation, preset ${s('preset')}.`;
    case 'navigate': return `Offering a link to ${s('href')}.`;
  }
}

// ── Reads ───────────────────────────────────────────────────────────────────────────────────────────────────

function boardOf(db: Database.Database, t: ThreadRow): StudioBoard {
  const ops = (db.prepare('SELECT * FROM studio_ops WHERE thread_id = ? ORDER BY id DESC LIMIT ?').all(t.id, BOARD_OPS_SHOWN) as OpRow[]).map(opOf);
  return { gameId: t.gameId, slug: t.slug, readAt: new Date().toISOString(), cards: liveCards(db, t.id).map(wire), ops };
}

export function readBoard(gameId: string, slug: string): StudioBoard {
  const t = getThreadRow(gameId, slug);
  if (!t) return { gameId, slug, readAt: new Date().toISOString(), cards: [], ops: [] };
  return boardOf(getStudioDb(), t);
}

const publishBoard = (t: ThreadRow) => publishStudioEvent(t.gameId, t.slug, { type: 'board', board: boardOf(getStudioDb(), t) });

function publishRefusal(t: ThreadRow | undefined, r: DoorRefused): DoorRefused {
  if (t) publishStudioEvent(t.gameId, t.slug, { type: 'refused', turn: t.turn, refusal: r.refusal, reason: r.reason });
  return r;
}

function bindingsFor(gameId: string, t: ThreadRow | undefined): DoorBindings | undefined {
  return t && isGameId(gameId) ? realBindings(getGame(gameId), t) : undefined;
}

// ── Door + apply ────────────────────────────────────────────────────────────────────────────────────────────

export interface ShowOptions {
  /** `ask` = the asks route placing the card for a question it just filed (op kind `ask`). */
  kind?: 'show' | 'ask';
  /** Override the real bindings (tests; the asks route's dry run for an ask not yet on disk). */
  bindings?: DoorBindings;
}

/** The door's verdict for a request, without applying it (and without publishing a refusal). */
export function previewShow(gameId: string, slug: string, req: unknown, by: StudioOp['by'], opts: ShowOptions = {}): DoorVerdict {
  const t = getThreadRow(gameId, slug);
  const db = getStudioDb();
  const bindings = opts.bindings ?? bindingsFor(gameId, t);
  if (!t || !bindings) return { ok: false, refusal: 'unknown-thread', reason: `no thread ${slug} in ${gameId}` };
  return validateShow(req, { thread: t, liveCards: liveCards(db, t.id).map(wire), opsThisTurn: assistantOpsInTurn(db, t.id, t.turn), by, bindings });
}

/** `pof_studio_show` (and the ask card): door, then record + effect in one transaction, then the `board` event. */
export function applyShow(gameId: string, slug: string, req: unknown, by: StudioOp['by'], opts: ShowOptions = {}): StudioOpResult {
  const t = getThreadRow(gameId, slug);
  const v = previewShow(gameId, slug, req, by, opts);
  if (!v.ok) return publishRefusal(t, v);
  const thread = t!;
  const db = getStudioDb();
  const now = new Date().toISOString();
  let result: { op: StudioOp; card: CardState };
  if (v.kind === 'show') {
    const card: CardState = {
      id: `card-${randomUUID().replace(/-/g, '').slice(0, 12)}`, ...v.draft, params: v.draft.params as StudioCard['params'],
      order: liveCards(db, thread.id).length, pinned: false, highlighted: false, createdAt: now,
    };
    const kind = opts.kind ?? 'show';
    const notes = v.notes.length ? ` (${v.notes.join('; ')}.)` : '';
    result = db.transaction(() => {
      const op = insertOp(db, thread, { kind, cardId: card.id, line: `${showLine(card.view, v.draft.params, kind)}${notes}`, by, before: null, after: card });
      effects.putCard(db, thread.id, card);
      return { op, card };
    })();
  } else if (v.kind === 'focus') {
    const before = cardById(db, v.target.id)!;
    const after = { ...before, order: 0 };
    result = db.transaction(() => {
      const op = insertOp(db, thread, { kind: 'focus', cardId: before.id, line: `Moved ${quoted(before)} to the top.`, by, before, after });
      effects.setOrder(db, orderWith(db, thread.id, before.id, 0));
      return { op, card: after };
    })();
  } else if (v.kind === 'remove') {
    const before = cardById(db, v.target.id)!;
    const after = { ...before, removedAt: now };
    result = db.transaction(() => {
      const op = insertOp(db, thread, { kind: 'remove', cardId: before.id, line: `Removed ${quoted(before)}.`, by, before, after });
      effects.putCard(db, thread.id, after);
      effects.setOrder(db, liveCards(db, thread.id).map((c) => c.id));
      return { op, card: after };
    })();
  } else {
    const before = cardById(db, v.target.id)!;
    const after = { ...before, highlighted: !before.highlighted };
    const line = after.highlighted ? `Highlighted ${quoted(before)}.` : `Took the highlight off ${quoted(before)}.`;
    result = db.transaction(() => {
      const op = insertOp(db, thread, { kind: 'highlight', cardId: before.id, line, by, before, after });
      effects.putCard(db, thread.id, after);
      return { op, card: after };
    })();
  }
  publishBoard(thread);
  return { ok: true, op: result.op, card: wire(cardById(db, result.card.id) ?? result.card) };
}

/** May the thread take one more (card-less) op now? `null` = yes. Used before the ready lane is written. */
export function checkThreadOp(gameId: string, slug: string, by: StudioOp['by']): DoorRefused | null {
  const t = getThreadRow(gameId, slug);
  const early = validateThreadOp({ thread: t, opsThisTurn: 0, by });
  if (early || !t) return early ?? { ok: false, refusal: 'unknown-thread', reason: `no thread ${slug} in ${gameId}` };
  const capped = by === 'assistant' && t.state === 'running' && assistantOpsInTurn(getStudioDb(), t.id, t.turn) >= STUDIO_MAX_OPS_PER_TURN;
  return capped ? { ok: false, refusal: 'op-cap', reason: `this turn already made ${STUDIO_MAX_OPS_PER_TURN} board changes` } : null;
}

/** The `ready` op line: no card, nothing to undo; it tells the owner the thread filed its lane. */
export function recordReadyOp(gameId: string, slug: string, line: string): StudioOpResult {
  const t = getThreadRow(gameId, slug);
  const refused = checkThreadOp(gameId, slug, 'assistant');
  if (refused || !t) return publishRefusal(t, refused ?? { ok: false, refusal: 'unknown-thread', reason: `no thread ${slug}` });
  const db = getStudioDb();
  const op = db.transaction(() => insertOp(db, t, { kind: 'ready', line, by: 'assistant', before: null, after: null }))();
  publishBoard(t);
  return { ok: true, op };
}

// ── Revert (undo, Stop) ─────────────────────────────────────────────────────────────────────────────────────

/** Puts the card back as `before_json` says (null = the op created it, so it goes), keeping its current pin. */
function revert(db: Database.Database, threadId: number, row: OpRow, at: string): void {
  if (row.card_id) {
    const cur = cardById(db, row.card_id);
    const before = row.before_json ? (JSON.parse(row.before_json) as CardState) : null;
    if (!before) {
      if (cur && !cur.removedAt) {
        effects.putCard(db, threadId, { ...cur, removedAt: at });
        effects.setOrder(db, liveCards(db, threadId).map((c) => c.id));
      }
    } else {
      const { removedAt: _gone, ...restored } = before;
      void _gone;
      effects.putCard(db, threadId, { ...restored, pinned: cur?.pinned ?? before.pinned });
      effects.setOrder(db, orderWith(db, threadId, before.id, before.order));
    }
  }
  db.prepare('UPDATE studio_ops SET undone_at = ? WHERE id = ?').run(at, row.id);
}

/**
 * Stop: put every card back exactly as it was before turn `turn`'s first op (ops of that turn are marked undone,
 * newest first). Returns how many ops were rolled back (0 = "Stopped. Nothing changed.").
 */
export function restoreBeforeTurn(threadId: number, turn: number): number {
  const db = getStudioDb();
  const rows = db.prepare("SELECT * FROM studio_ops WHERE thread_id = ? AND turn = ? AND by = 'assistant' AND undone_at IS NULL ORDER BY id DESC").all(threadId, turn) as OpRow[];
  if (rows.length === 0) return 0;
  const ownerTouchedLater = db.prepare("SELECT 1 FROM studio_ops WHERE thread_id = ? AND card_id = ? AND id > ? AND by = 'owner' AND undone_at IS NULL LIMIT 1");
  const at = new Date().toISOString();
  db.transaction(() => {
    for (const r of rows) {
      if (r.card_id && ownerTouchedLater.get(threadId, r.card_id, r.id)) db.prepare('UPDATE studio_ops SET undone_at = ? WHERE id = ?').run(at, r.id);
      else revert(db, threadId, r, at);
    }
  })();
  const t = db.prepare('SELECT game_id AS gameId, slug FROM studio_threads WHERE id = ?').get(threadId) as { gameId: string; slug: string } | undefined;
  const row = t ? getThreadRow(t.gameId, t.slug) : undefined;
  if (row) publishBoard(row);
  return rows.length;
}

// ── Owner controls ──────────────────────────────────────────────────────────────────────────────────────────

export interface OwnerControl { action: 'undo' | 'remove-card' | 'pin' | 'unpin'; cardId?: string }
export type OwnerControlResult = { ok: true; board: StudioBoard; op?: StudioOp } | DoorRefused;

/** The owner's board controls (host actions; the control route behind the human gate is their only caller). */
export function applyOwnerControl(gameId: string, slug: string, ctl: OwnerControl): OwnerControlResult {
  const t = getThreadRow(gameId, slug);
  if (!t) return { ok: false, refusal: 'unknown-thread', reason: `no thread ${slug} in ${gameId}` };
  const db = getStudioDb();
  const at = new Date().toISOString();
  let op: StudioOp | undefined;
  if (ctl.action === 'undo') {
    const row = db.prepare('SELECT * FROM studio_ops WHERE thread_id = ? AND undone_at IS NULL AND card_id IS NOT NULL ORDER BY id DESC LIMIT 1').get(t.id) as OpRow | undefined;
    if (!row) return { ok: false, refusal: 'stale-target', reason: 'nothing to undo' };
    db.transaction(() => revert(db, t.id, row, at))();
    op = { ...opOf(row), undone: true };
  } else {
    const card = ctl.cardId ? liveCards(db, t.id).find((c) => c.id === ctl.cardId) : undefined;
    if (!card) return { ok: false, refusal: 'stale-target', reason: `no live card ${ctl.cardId ?? '(none named)'}` };
    if (ctl.action === 'remove-card') {
      const after = { ...card, removedAt: at };
      op = db.transaction(() => {
        const o = insertOp(db, t, { kind: 'remove', cardId: card.id, line: `Removed ${quoted(card)}.`, by: 'owner', before: card, after });
        effects.putCard(db, t.id, after);
        effects.setOrder(db, liveCards(db, t.id).map((c) => c.id));
        return o;
      })();
    } else {
      // Pin is the owner's marker, not an op: StudioOpKind has no pin, and undo must not take the owner's pin away.
      effects.putCard(db, t.id, { ...card, pinned: ctl.action === 'pin' });
    }
  }
  publishBoard(t);
  return { ok: true, board: boardOf(db, t), ...(op ? { op } : {}) };
}
