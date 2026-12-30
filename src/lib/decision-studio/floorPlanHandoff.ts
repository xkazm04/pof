/**
 * Server-only: the Hall's hand-off ("Move to production: hand off to the agent", `POST /studio/handoff`), the owner's
 * one click at the end of onboarding.
 * In ONE transaction on Poof's DB:
 *  - `setMeta { phase: 'production' }`, only when the game's phase is empty or `concept` (a later phase is kept);
 *  - `logWork { title: HANDOFF_WORK_TITLE, state: 'planned' }` (by the agent), unless a run with that title exists
 *    (then it is reused, never duplicated);
 *  - a `studio_requests` row with `kind = 'handoff'` (the agent's Studio inbox, the same queue a "more" ask uses; no
 *    exploration, so `exploration_id` is `''`) whose direction tells the agent to fill the Floor Plan.
 *
 * Idempotent. "Already handed off" is remembered by that request row: a game with any `kind = 'handoff'` request (in
 * any state) answers `already: true` and nothing is written. The work row is not the record (an agent may log a run
 * with the same title itself, or move it to done), only the thing reused.
 */
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { logger } from '@/lib/logger';
import { publishStatusChanged } from '@/lib/game-status/events';
import { logWork } from '@/lib/game-status/productionWrites';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { isWellFormedGameId } from '@/lib/games/types';
import { HANDOFF_WORK_TITLE } from './completion';
import type { HandoffResult } from './media';
import type { StudioResult } from './studio';
import { getStudioDb } from './studioDb';
import { floorPlanUrl } from './urls';

export { HANDOFF_WORK_TITLE };
export const HANDOFF_KIND = 'handoff';
export const PRODUCTION_PHASE = 'production';

/**
 * The agent's request text: what happened, what to do and how to close it. It names tools, not files: the agent works
 * in the game's folder, where Poof's own documents (`docs/agents/floor-plan-handoff.md`) are not.
 */
export function handoffDirection(gameId: string, workId: string): string {
  return `The owner finished onboarding in the Hall and moved ${gameId} to production on the Floor Plan. Fill the Floor Plan for ${gameId} `
    + 'from the owner\'s answers, the picked variants (with their images), the game folder and its reports, by poof_status_guide '
    + '(the game\'s records, Production, Tech indicators, Daily run). Every state comes from a file or a check; a gap stays a gap. '
    + `Move work run ${workId} to running while you fill and to done when finished, then settle this request with poof_inbox_ack, `
    + 'the note naming what stayed empty and why.';
}

interface HandoffRefs { requestId?: string; workId?: string; phase: string }

function refsOf(db: Database.Database, gameId: string): HandoffRefs {
  const req = db.prepare(`SELECT id FROM studio_requests WHERE game_id = ? AND kind = ? ORDER BY created_at, rowid LIMIT 1`)
    .get(gameId, HANDOFF_KIND) as { id: string } | undefined;
  const work = db.prepare('SELECT id FROM gs_work WHERE game_id = ? AND title = ? ORDER BY started_at, rowid LIMIT 1')
    .get(gameId, HANDOFF_WORK_TITLE) as { id: string } | undefined;
  const meta = db.prepare('SELECT phase FROM gs_meta WHERE game_id = ?').get(gameId) as { phase: string | null } | undefined;
  return { ...(req ? { requestId: req.id } : {}), ...(work ? { workId: work.id } : {}), phase: meta?.phase ?? '' };
}

class HandoffRefusal extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 | 500) { super(message); }
}

export function handOff(gameId: string, opts: { now?: Date } = {}): StudioResult<HandoffResult> {
  if (!isWellFormedGameId(gameId)) return { ok: false, error: `"${gameId}" is not a game id`, status: 404 };
  const db = getStudioDb();
  getStatusDb();
  const now = opts.now ?? new Date();
  const url = floorPlanUrl(gameId);
  try {
    const res = db.transaction((): StudioResult<HandoffResult> => {
      const cur = refsOf(db, gameId);
      if (cur.requestId) {
        return { ok: true, data: { floorPlanUrl: url, phase: cur.phase, ...(cur.workId ? { workId: cur.workId } : {}), requestId: cur.requestId, already: true } };
      }
      // Nested writes run as savepoints of this transaction: a refusal below rolls every one of them back.
      let phase = cur.phase;
      if (!phase || phase === 'concept') {
        const m = setMeta(gameId, { phase: PRODUCTION_PHASE, by: 'you' }, { db, now });
        if (!m.ok) throw new HandoffRefusal(`the phase was not set: ${m.error}`, m.status);
        phase = PRODUCTION_PHASE;
      }
      let workId = cur.workId;
      if (!workId) {
        const w = logWork(gameId, { title: HANDOFF_WORK_TITLE, state: 'planned' }, { db, now });
        if (!w.ok) throw new HandoffRefusal(`the fill run was not logged: ${w.error}`, w.status);
        workId = w.data.id;
      }
      const requestId = `rq-${randomUUID().replace(/-/g, '').slice(0, 12)}`;
      db.prepare(`INSERT INTO studio_requests (id, game_id, exploration_id, direction, kind, state, created_at, settled_at, note)
        VALUES (?, ?, '', ?, ?, 'pending', ?, NULL, NULL)`).run(requestId, gameId, handoffDirection(gameId, workId), HANDOFF_KIND, now.toISOString());
      return { ok: true, data: { floorPlanUrl: url, phase, workId, requestId } };
    }).immediate();
    // The request row is not a status write: the page is told once everything is in.
    if (res.ok && !res.data.already && !db.inTransaction) publishStatusChanged(gameId, now.toISOString());
    return res;
  } catch (e) {
    if (e instanceof HandoffRefusal) return { ok: false, error: e.message, status: e.status };
    logger.error(`[studio] the handoff of ${gameId} failed, nothing was changed:`, e);
    return { ok: false, error: `the handoff failed, nothing was changed: ${e instanceof Error ? e.message : String(e)}`, status: 500 };
  }
}
