/**
 * Server-only: the agent's writes to what a game is MADE of and what is being done on it (`production.ts` in
 * `@pof-std/contracts`). Same rules as `writes.ts`: validated first, one transaction, a history line, `status.changed`
 * after the commit; a refusal changes nothing.
 *
 *  - `setProduction { acts?, characters?, inventory?, by? }`: each part given replaces that part whole; parts left out
 *    keep what is stored. The result is validated as one (every act a character or an item names must exist). Writing
 *    the same production again changes nothing and appends no history.
 *  - `logWork { id?, title?, state, room?, note?, by? }`: start a run (no id: a new one, `title` required) or move one
 *    (`id`). A run that reaches `done` or `failed` gets its end time; a history line is written when a run starts and
 *    when its state changes, never for a note alone (a heartbeat).
 */
import { randomUUID } from 'node:crypto';
import {
  PLAN_ROOM_IDS, ProductionBodySchema, WorkStateSchema, refineProduction, runParse,
  type InventoryGroup, type ProductionAct, type ProductionCharacter, type WorkState,
} from '@pof-std/contracts';
import { appendHistory, byOf, issuesText, refuse, run, touchMeta, type WriteOpts, type WriteResult } from './writes';
import type { ProductionRow, WorkRow } from './statusDb';

export interface ProductionInput {
  acts?: ProductionAct[];
  characters?: ProductionCharacter[];
  inventory?: InventoryGroup[];
  by?: string;
}

const ProductionInputSchema = ProductionBodySchema.superRefine(refineProduction);
const PARTS = ['acts', 'characters', 'inventory'] as const;
const EMPTY = { acts: [], characters: [], inventory: [] };

export interface ProductionWriteResult { changed: string[]; historyId?: number }

export function setProduction(gameId: string, input: ProductionInput, opts: WriteOpts = {}): WriteResult<ProductionWriteResult> {
  return run<ProductionWriteResult>(gameId, opts, (db, at) => {
    const given = PARTS.filter((k) => input?.[k] !== undefined);
    if (!given.length) refuse('give acts, characters, inventory or any of them (each replaces that part whole)');
    const who = byOf(input.by);
    const old = db.prepare('SELECT * FROM gs_production WHERE game_id = ?').get(gameId) as ProductionRow | undefined;
    const base = old ? { ...EMPTY, ...(JSON.parse(old.body_json) as object) } : EMPTY;
    const next = { ...base, ...Object.fromEntries(given.map((k) => [k, input[k]])) };
    const parsed = runParse(ProductionInputSchema, next);
    if (!parsed.ok) return refuse(issuesText('', parsed.issues));
    const body = parsed.value;
    const refs = [...new Set(body.characters.flatMap((c) => (c.image && 'asset' in c.image ? [c.image.asset] : [])))];
    if (refs.length) {
      const known = new Set((db.prepare(`SELECT id FROM gs_assets WHERE game_id = ? AND id IN (${refs.map(() => '?').join(', ')})`)
        .all(gameId, ...refs) as { id: string }[]).map((r) => r.id));
      const unknown = refs.filter((r) => !known.has(r));
      if (unknown.length) refuse(`unknown asset id ${unknown.map((u) => JSON.stringify(u)).join(', ')}: import it with importAssets first, or use { path }`);
    }
    const json = JSON.stringify(body);
    if (old && old.body_json === json && old.by === who) return { value: { changed: [] }, changed: false };
    const before = old ? (JSON.parse(old.body_json) as Record<string, unknown>) : {};
    const changed = PARTS.filter((k) => JSON.stringify(before[k] ?? []) !== JSON.stringify(body[k]));
    db.prepare(`INSERT INTO gs_production (game_id, body_json, by, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(game_id) DO UPDATE SET body_json = excluded.body_json, by = excluded.by, updated_at = excluded.updated_at`).run(gameId, json, who, at);
    touchMeta(db, gameId, at);
    const counts = `${body.acts.length} acts, ${body.characters.length} characters, ${body.inventory.length} groups`;
    const historyId = appendHistory(db, gameId, at, {
      who, kind: 'production-set', what: `Production set: ${changed.length ? changed.join(', ') : 'unchanged parts rewritten'} (${counts})`,
    });
    return { value: { changed, historyId }, changed: true };
  });
}

export interface WorkInput {
  id?: string;
  title?: string;
  state: WorkState;
  room?: string;
  note?: string;
  by?: string;
}

const TERMINAL: ReadonlySet<WorkState> = new Set(['done', 'failed']);
const short = (v: unknown, field: string, max: number): string | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !v.trim()) refuse(`${field} must be a non-empty string`);
  const t = (v as string).trim();
  return t.length > max ? refuse(`${field} is longer than ${max} characters`) : t;
};

export interface WorkWriteResult { id: string; state: WorkState; historyId?: number }

export function logWork(gameId: string, input: WorkInput, opts: WriteOpts = {}): WriteResult<WorkWriteResult> {
  return run<WorkWriteResult>(gameId, opts, (db, at) => {
    const st = WorkStateSchema.safeParse(input?.state);
    if (!st.success) refuse(`state must be one of: ${WorkStateSchema.options.join(', ')}`);
    const state = st.data as WorkState;
    const title = short(input.title, 'title', 120);
    const note = short(input.note, 'note', 400);
    const room = input.room === undefined ? undefined
      : (PLAN_ROOM_IDS as readonly string[]).includes(input.room) ? input.room : refuse(`room must be one of: ${PLAN_ROOM_IDS.join(', ')}`);
    const ended = TERMINAL.has(state) ? at : null;
    if (input.id === undefined) {
      if (!title) refuse('title is required to start a run (give id to update one)');
      const who = byOf(input.by);
      const id = `w-${randomUUID().slice(0, 8)}`;
      db.prepare(`INSERT INTO gs_work (game_id, id, title, by, state, room, note, started_at, updated_at, ended_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(gameId, id, title, who, state, room ?? null, note ?? null, at, at, ended);
      touchMeta(db, gameId, at);
      const historyId = appendHistory(db, gameId, at, { who, kind: 'work-logged', to: state, what: `Work ${state === 'running' ? 'started' : state}: ${title}` });
      return { value: { id, state, historyId }, changed: true };
    }
    const cur = db.prepare('SELECT * FROM gs_work WHERE game_id = ? AND id = ?').get(gameId, input.id) as WorkRow | undefined;
    if (!cur) refuse(`no work run ${JSON.stringify(input.id)} for ${gameId}`, 404);
    const who = input.by === undefined ? cur.by : byOf(input.by);
    db.prepare(`UPDATE gs_work SET title = ?, by = ?, state = ?, room = ?, note = ?, updated_at = ?, ended_at = ? WHERE game_id = ? AND id = ?`)
      .run(title ?? cur.title, who, state, room ?? cur.room, note ?? cur.note, at, TERMINAL.has(state) ? (TERMINAL.has(cur.state as WorkState) && cur.ended_at ? cur.ended_at : at) : null, gameId, cur.id);
    touchMeta(db, gameId, at);
    if (cur.state === state) return { value: { id: cur.id, state }, changed: true };
    const historyId = appendHistory(db, gameId, at, {
      who, kind: 'work-logged', from: cur.state, to: state, what: `Work ${state}: ${title ?? cur.title}${note && TERMINAL.has(state) ? ` (${note})` : ''}`,
    });
    return { value: { id: cur.id, state, historyId }, changed: true };
  });
}
