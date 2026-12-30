/**
 * Server-only: the one door for thoughts (`dispatch.ts` in `@pof-std/contracts`). Same rules as the status writes
 * (`src/lib/game-status/writes.ts`): validated first, one transaction, a history line, `status.changed` after the
 * commit; a refusal changes nothing. Tables `gs_thoughts` + `gs_thought_parts` live in the status DB.
 *
 * The runner (`runner.ts`) and the routes call ONLY these functions. The rules (`docs/architecture/dispatch.md`):
 *  - A thought's parts come from the game's recipe of its kind (`recipes.ts` `gameRecipe`); with none, the thought is
 *    a FIT: one part 0 "Fit the recipe" (`fit`, gate review, one `text` item `recipe`). The agent stores the fitted
 *    recipe with `setRecipe`; approving part 0 saves it in the game folder (`saveGameRecipe`) and appends its parts
 *    as indices 1..n.
 *  - Each thought has one Daily run entry (`gs_work`, `thoughtId`), created in the same transaction and moved with
 *    every state change of the thought (`WORK_MIRROR`); its own `work-logged` lines are skipped, the thought writes
 *    `thought-*` history lines in the owner's words instead.
 *  - A thought stuck in apply (a red check, a commit or merge failure) lets the owner send the last approved part back.
 *  - A part's turn count (`turns`) resets when the thought moves to another part or the part is sent back.
 *  - A `session` thought is worked by the owner's own Claude Code session: every move it must know of is queued in the
 *    inbox in the SAME transaction (`queueThought`), and it ends by the session's own report (`finishSessionThought`).
 *    The other writer of these tables is `thoughtUnread.ts` (an item that expired or could not be worked).
 */
import { randomBytes } from 'node:crypto';
import type Database from 'better-sqlite3';
import type { z } from 'zod';
import {
  CreateThoughtBodySchema, DECIDED_BY_OWNER, RECIPE_DEFAULT_BUDGET, RecipeSchema, ReviewThoughtBodySchema, SetRecipeBodySchema,
  FinishThoughtBodySchema, SubmitPartBodySchema, THOUGHT_ENDED, THOUGHT_KIND_ROOM, THOUGHT_MAX, THOUGHT_WINDOW_MS, ThoughtProgressBodySchema,
  ThoughtSchema, runParse,
  type CreateThoughtBody, type FinishThoughtBody, type PartState, type Recipe, type RecipePart, type ReviewThoughtBody, type SetRecipeBody,
  type SubmitPartBody, type Thought, type ThoughtItem, type ThoughtRecords, type ThoughtPart, type ThoughtProgressBody, type ThoughtState,
  type WorkState,
} from '@pof-std/contracts';
import { appendHistory, byOf, expireInbox, issuesText, refuse, run, type WriteOpts, type WriteResult } from '@/lib/game-status/writes';
import { writeWork } from '@/lib/game-status/productionWrites';
import { ensureStatusTables, getStatusDb, type ThoughtPartRow, type ThoughtRow } from '@/lib/game-status/statusDb';
import { withOutsideNote } from '@/lib/dispatch/outsideNote';
import { gameRecipe, saveGameRecipe } from '@/lib/dispatch/recipes';
import type { RunProcess } from '@/lib/dispatch/leftover';
import { APPLY_FAILED_MARK, applyStopOf, boundedReason } from '@/lib/dispatch/apply';
import { queueThought } from '@/lib/dispatch/thoughtInbox';
import { canTellSessionAgain } from '@/lib/dispatch/thoughtPending';

/** What happens after a write, for the caller to hand to the runner. */
export type NextStep = 'wait' | 'continue' | 'apply' | 'none';

/** Part 0 of a thought whose game has no recipe of its kind yet. */
export const FIT_PART: RecipePart = {
  id: 'fit',
  title: 'Fit the recipe',
  gate: 'review',
  produces: [{ id: 'recipe', label: 'Recipe for this game', type: 'text', brief: 'Poof\'s default recipe for this kind, fitted to this game' }],
};

/** How many words of the owner's text make the first title. */
export const TITLE_WORDS = 8;

/** The Daily run entry's state (and note) for each thought state. */
const WORK_MIRROR: Readonly<Record<ThoughtState, WorkState>> = {
  running: 'running', review: 'paused', applying: 'running', stuck: 'paused', interrupted: 'paused',
  done: 'done', failed: 'failed', cancelled: 'failed',
};

/* ------------------------------------------------------------ helpers */

function parsed<T>(schema: z.ZodType<T>, body: unknown): T {
  const r = runParse(schema, body);
  return r.ok ? r.value : refuse(issuesText('', r.issues));
}

export function titleOf(text: string): string {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const head = words.slice(0, TITLE_WORDS).join(' ');
  const t = words.length > TITLE_WORDS ? `${head}...` : head;
  return t.length > 120 ? `${t.slice(0, 117)}...` : t;
}

function newId(db: Database.Database, gameId: string): string {
  for (;;) {
    const id = `t-${randomBytes(4).toString('hex')}`;
    if (!db.prepare('SELECT 1 FROM gs_thoughts WHERE game_id = ? AND id = ?').get(gameId, id)) return id;
  }
}

function dbOf(opts: WriteOpts): Database.Database {
  const db = opts.db ?? getStatusDb();
  if (opts.db) ensureStatusTables(db);
  return db;
}

function parseJson<T>(text: string | null): T | null {
  if (text === null) return null;
  try { return JSON.parse(text) as T; } catch { return null; }
}

function storedRecipe(row: ThoughtRow): Recipe | null {
  const r = RecipeSchema.safeParse(parseJson(row.recipe_json));
  return r.success ? r.data : null;
}

/** The recipe part a stored part index stands for (part 0 of a fit is `FIT_PART`). */
function specOf(row: ThoughtRow, index: number): RecipePart | undefined {
  if (row.fitting && index === 0) return FIT_PART;
  return storedRecipe(row)?.parts[index - (row.fitting ? 1 : 0)];
}

function partRows(db: Database.Database, gameId: string, id: string): ThoughtPartRow[] {
  return db.prepare('SELECT * FROM gs_thought_parts WHERE game_id = ? AND thought_id = ? ORDER BY idx').all(gameId, id) as ThoughtPartRow[];
}

function toPart(p: ThoughtPartRow): ThoughtPart {
  return {
    index: p.idx, id: p.part_id, title: p.title, gate: p.gate as ThoughtPart['gate'], state: p.state as PartState,
    items: parseJson<ThoughtItem[]>(p.items_json) ?? [], ...(p.note ? { note: p.note } : {}), updatedAt: p.updated_at,
  };
}

/** The wire shape; `undefined` when a stored row no longer parses (skipped, never fatal). */
function toThought(row: ThoughtRow, parts: ThoughtPartRow[]): Thought | undefined {
  const t = ThoughtSchema.safeParse({
    id: row.id, kind: row.kind, worker: row.worker, text: row.text, title: row.title, room: row.room, state: row.state,
    parts: parts.map(toPart), partIndex: row.part_index,
    ...(row.reason ? { reason: row.reason } : {}), ...(row.branch ? { branch: row.branch } : {}),
    ...(row.records_json ? { records: parseJson(row.records_json) } : {}),
    workRunId: row.work_run_id, createdAt: row.created_at, updatedAt: row.updated_at,
    ...(row.ended_at ? { endedAt: row.ended_at } : {}),
  });
  return t.success ? t.data : undefined;
}

function readRow(db: Database.Database, gameId: string, id: string): ThoughtRow | undefined {
  return db.prepare('SELECT * FROM gs_thoughts WHERE game_id = ? AND id = ?').get(gameId, id) as ThoughtRow | undefined;
}

function mustRow(db: Database.Database, gameId: string, id: unknown): ThoughtRow {
  const row = typeof id === 'string' ? readRow(db, gameId, id) : undefined;
  return row ?? refuse(`no thought ${JSON.stringify(id)} for ${gameId}`, 404);
}

function mustLive(row: ThoughtRow): void {
  if (THOUGHT_ENDED.has(row.state as ThoughtState)) refuse(`thought ${row.id} has ended (${row.state}); nothing more can change on it`, 409);
}

function assemble(db: Database.Database, gameId: string, id: string): Thought {
  const row = readRow(db, gameId, id);
  const t = row ? toThought(row, partRows(db, gameId, id)) : undefined;
  return t ?? refuse(`thought ${id} no longer reads back as a thought`, 500);
}

function insertPart(db: Database.Database, gameId: string, id: string, index: number, spec: RecipePart, state: PartState, at: string): void {
  db.prepare(`INSERT INTO gs_thought_parts (game_id, thought_id, idx, part_id, title, gate, state, items_json, note, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, '[]', NULL, ?)`).run(gameId, id, index, spec.id, spec.title, spec.gate, state, at);
}

function setPart(db: Database.Database, gameId: string, id: string, index: number, fields: { state?: PartState; items?: ThoughtItem[]; note?: string | null }, at: string): void {
  const sets: string[] = ['updated_at = ?'];
  const vals: unknown[] = [at];
  if (fields.state !== undefined) { sets.push('state = ?'); vals.push(fields.state); }
  if (fields.items !== undefined) { sets.push('items_json = ?'); vals.push(JSON.stringify(fields.items)); }
  if (fields.note !== undefined) { sets.push('note = ?'); vals.push(fields.note); }
  db.prepare(`UPDATE gs_thought_parts SET ${sets.join(', ')} WHERE game_id = ? AND thought_id = ? AND idx = ?`).run(...vals, gameId, id, index);
}

interface RowPatch {
  state?: ThoughtState; part_index?: number; reason?: string | null; branch?: string; title?: string; room?: string;
  recipe_json?: string; session_id?: string | null; worktree?: string; turns?: number;
  pid?: number | null; pid_started_at?: number | null;
}

function setRow(db: Database.Database, row: ThoughtRow, patch: RowPatch, at: string): void {
  const sets: string[] = ['updated_at = ?'];
  const vals: unknown[] = [at];
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  if (patch.state !== undefined) {
    sets.push('ended_at = ?');
    vals.push(THOUGHT_ENDED.has(patch.state) ? (row.ended_at ?? at) : null);
  }
  db.prepare(`UPDATE gs_thoughts SET ${sets.join(', ')} WHERE game_id = ? AND id = ?`).run(...vals, row.game_id, row.id);
}

/** Move the thought's Daily run entry: its state from `WORK_MIRROR`, and a note on what is happening. */
function mirror(db: Database.Database, gameId: string, row: ThoughtRow, state: ThoughtState, note: string, at: string): void {
  writeWork(db, gameId, at, { id: row.work_run_id, state: WORK_MIRROR[state], note: note.slice(0, 400) }, { history: false });
}

/** The Daily run note of a session thought that waits for its finish report. */
const FINISHING = 'Finishing: your session runs the checks and commits';

/** The stored part note's limit (`ThoughtPartSchema.note`). */
const PART_NOTE_MAX = 2000;

/** Send-back outside a review: only the last approved part of a thought whose apply stopped on its own work. */
function checkSendBackAfterApply(row: ThoughtRow, parts: ThoughtPartRow[], partIndex: number): void {
  if (row.state === 'applying') {
    refuse(row.worker === 'session' ? 'your session is finishing this thought now; wait for its report'
      : 'the checks and the merge are running now; wait for them to end', 409);
  }
  const last = parts[parts.length - 1];
  if (partIndex !== row.part_index || row.part_index !== last?.idx || last.state !== 'approved' || !applyStopOf(row.reason)) {
    refuse('sending a part back does not help with why this thought is stuck; do what the reason says, then press Resume', 409);
  }
}

const labels = (items: { label: string }[]) => items.map((i) => i.label).join(', ');

/* ------------------------------------------------------------ owner moves */

/**
 * The owner sends a thought: a `t-<8hex>` row in state `running`, its parts from the game's recipe of that kind (or a
 * single part 0 "Fit the recipe" when the game has none yet), and a linked Daily run entry (`logWork`, `thoughtId`).
 * A body with `records` needs them already read and checked against the room (`opts.records`, `thoughtRecords.ts`).
 */
export function createThought(gameId: string, body: CreateThoughtBody, opts: WriteOpts & { records?: ThoughtRecords } = {}): WriteResult<{ thought: Thought }> {
  return run(gameId, opts, (db, at) => {
    const b = parsed(CreateThoughtBodySchema, body);
    const records = opts.records ? JSON.stringify(opts.records) : null;
    // Never a thought that silently lost what it was about.
    if (b.records && !records) refuse('the records of this thought were not read from their room; nothing was sent', 500);
    const recipe = gameRecipe(gameId, b.kind);
    const specs = recipe ? recipe.parts : [FIT_PART];
    const id = newId(db, gameId);
    const title = titleOf(b.text);
    const room = recipe?.room ?? THOUGHT_KIND_ROOM[b.kind];
    const work = writeWork(db, gameId, at, {
      title, state: 'running', room, by: DECIDED_BY_OWNER, thoughtId: id,
      note: b.worker === 'session' ? `Sent to your session: ${specs[0].title}` : `Working on: ${specs[0].title}`,
    }, { history: false });
    db.prepare(`INSERT INTO gs_thoughts (game_id, id, kind, text, title, room, state, part_index, reason, branch, work_run_id,
      fitting, recipe_json, session_id, worktree, turns, created_at, updated_at, ended_at, worker, records_json)
      VALUES (?, ?, ?, ?, ?, ?, 'running', 0, NULL, NULL, ?, ?, ?, NULL, NULL, 0, ?, ?, NULL, ?, ?)`)
      .run(gameId, id, b.kind, b.text.trim(), title, room, work.value.id, recipe ? 0 : 1, recipe ? JSON.stringify(recipe) : null, at, at, b.worker, records);
    specs.forEach((s, i) => insertPart(db, gameId, id, i, s, i === 0 ? 'running' : 'todo', at));
    appendHistory(db, gameId, at, { who: DECIDED_BY_OWNER, kind: 'thought-sent', to: 'running', what: `Thought sent: ${title}` });
    queueThought(db, { game_id: gameId, id, worker: b.worker, records_json: records }, at, 'sent', `Sent a thought to your session: ${title}`);
    return { value: { thought: assemble(db, gameId, id) }, changed: true };
  });
}

export function getThought(gameId: string, id: string, opts: WriteOpts = {}): Thought | undefined {
  const db = dbOf(opts);
  const row = readRow(db, gameId, id);
  return row ? toThought(row, partRows(db, gameId, id)) : undefined;
}

const ENDED_LIST = [...THOUGHT_ENDED].map((s) => `'${s}'`).join(', ');

/** Live thoughts (not done, failed or cancelled), every game when `gameId` is omitted: the runner's restart scan. */
export function listLiveThoughts(gameId?: string, opts: WriteOpts = {}): Thought[] {
  const db = dbOf(opts);
  const rows = (gameId === undefined
    ? db.prepare(`SELECT * FROM gs_thoughts WHERE state NOT IN (${ENDED_LIST}) ORDER BY updated_at DESC`).all()
    : db.prepare(`SELECT * FROM gs_thoughts WHERE game_id = ? AND state NOT IN (${ENDED_LIST}) ORDER BY updated_at DESC`).all(gameId)) as ThoughtRow[];
  return rows.flatMap((r) => { const t = toThought(r, partRows(db, r.game_id, r.id)); return t ? [t] : []; });
}

export interface EndedThought {
  id: string;
  endedAt: string;
  /** Where its turns ran, when one did. */
  worktree?: string;
  /** Its session is still on record, so it may still run. */
  process?: boolean;
}

export function listEndedThoughts(gameId: string, opts: WriteOpts = {}): EndedThought[] {
  const rows = dbOf(opts).prepare("SELECT id, ended_at, worktree, pid FROM gs_thoughts WHERE game_id = ? AND state IN ('done', 'failed', 'cancelled') AND ended_at IS NOT NULL")
    .all(gameId) as { id: string; ended_at: string; worktree: string | null; pid: number | null }[];
  return rows.map((r) => ({ id: r.id, endedAt: r.ended_at, ...(r.worktree ? { worktree: r.worktree } : {}), ...(r.pid ? { process: true } : {}) }));
}

/** The snapshot's list: live thoughts plus those changed within `THOUGHT_WINDOW_MS`, newest first, at most `THOUGHT_MAX`. */
export function readThoughts(gameId: string, now: Date, opts: WriteOpts = {}): Thought[] | undefined {
  const db = dbOf(opts);
  const since = new Date(now.getTime() - THOUGHT_WINDOW_MS).toISOString();
  const rows = db.prepare(`SELECT * FROM gs_thoughts WHERE game_id = ? AND (state NOT IN (${ENDED_LIST}) OR updated_at >= ?)
    ORDER BY updated_at DESC, created_at DESC LIMIT ?`).all(gameId, since, THOUGHT_MAX) as ThoughtRow[];
  const out = rows.flatMap((r) => { const t = toThought(r, partRows(db, gameId, r.id)); return t ? [t] : []; });
  return out.length ? out : undefined;
}

/**
 * The owner reviews the current part (must be in `review`): `approve` -> part `approved`, next part `running`
 * (`continue`) or, after the last part, thought `applying` (`apply`); `send-back` (note required) -> part `sent-back`
 * then `running` again (`continue`), also for the last approved part of a thought stuck in apply (its note then carries
 * the failure for the agent); `pick` -> stores the variant on the item (`wait`). Approving part 0 of a fit
 * saves the recipe in the game folder (`saveGameRecipe`) and appends the recipe's parts.
 */
export function reviewThought(gameId: string, id: string, body: ReviewThoughtBody, opts: WriteOpts = {}): WriteResult<{ thought: Thought; next: NextStep }> {
  return run(gameId, opts, (db, at) => {
    const b = parsed(ReviewThoughtBodySchema, body);
    if (b.action === 'send-back' && !b.note?.trim()) refuse('send-back needs a note: what should change');
    if (b.action === 'pick' && (!b.itemId || !b.variantId)) refuse('pick needs itemId and variantId');
    const row = mustRow(db, gameId, id);
    mustLive(row);
    const parts = partRows(db, gameId, row.id);
    const part = parts.find((p) => p.idx === row.part_index);
    const afterApply = b.action === 'send-back' && (row.state === 'stuck' || row.state === 'applying');
    if (afterApply) checkSendBackAfterApply(row, parts, b.partIndex);
    if (!part || b.partIndex !== row.part_index || (!afterApply && part.state !== 'review')) {
      refuse(`part ${b.partIndex} is not waiting for your review (the current part is ${row.part_index}, ${part?.state ?? 'missing'})`, 409);
    }
    const items = parseJson<ThoughtItem[]>(part.items_json) ?? [];
    const you = DECIDED_BY_OWNER;

    if (b.action === 'pick') {
      const i = items.findIndex((it) => it.id === b.itemId);
      if (i < 0) refuse(`part ${part.idx} has no item ${JSON.stringify(b.itemId)} (items: ${items.map((it) => it.id).join(', ')})`, 404);
      if (!items[i].variants && !items[i].explorationId) refuse(`item ${b.itemId} has no variants to pick from`, 409);
      if (items[i].variants && !items[i].variants!.some((v) => v.id === b.variantId)) {
        refuse(`variant ${JSON.stringify(b.variantId)} is not one of ${items[i].variants!.map((v) => v.id).join(', ')}`, 400);
      }
      items[i] = { ...items[i], picked: b.variantId };
      setPart(db, gameId, row.id, part.idx, { items }, at);
      setRow(db, row, {}, at);
      appendHistory(db, gameId, at, { who: you, kind: 'thought-reviewed', what: `You picked a variant for ${items[i].label}: ${row.title}` });
      return { value: { thought: assemble(db, gameId, row.id), next: 'wait' as NextStep }, changed: true };
    }

    if (b.action === 'send-back') {
      const note = (b.note as string).trim();
      const failed = afterApply ? `\n\n${APPLY_FAILED_MARK} ${row.reason}` : '';
      if (note.length + failed.length > PART_NOTE_MAX) refuse(`the note is too long: keep it under ${PART_NOTE_MAX - failed.length} characters`);
      setPart(db, gameId, row.id, part.idx, { state: 'sent-back', note: `${note}${failed}` }, at);
      setRow(db, row, { state: 'running', turns: 0, reason: null }, at);
      mirror(db, gameId, row, 'running', `Redoing ${part.title}: ${note}`, at);
      appendHistory(db, gameId, at, { who: you, kind: 'thought-reviewed', from: part.state, to: 'sent-back', what: `You sent back ${part.title}: ${note}` });
      queueThought(db, row, at, 'sent-back', `Sent ${part.title} back: ${row.title}`, note);
      return { value: { thought: assemble(db, gameId, row.id), next: 'continue' as NextStep }, changed: true };
    }

    // approve
    const unpicked = items.filter((it) => (it.variants || it.explorationId) && !it.picked);
    if (unpicked.length) refuse(`pick a variant first for: ${labels(unpicked)}`, 409);
    setPart(db, gameId, row.id, part.idx, { state: 'approved' }, at);
    let lastIndex = parts[parts.length - 1].idx;
    let room: string | undefined;
    if (row.fitting && part.idx === 0) {
      const recipe = storedRecipe(row);
      if (!recipe) refuse('the agent has not stored the fitted recipe yet (setRecipe); send the part back or wait', 409);
      const saved = saveGameRecipe(gameId, recipe);
      if (!saved.ok) refuse(`the recipe could not be saved in the game folder: ${saved.error}`, 500);
      recipe.parts.forEach((s, i) => insertPart(db, gameId, row.id, i + 1, s, 'todo', at));
      lastIndex = recipe.parts.length;
      room = recipe.room;
    }
    appendHistory(db, gameId, at, { who: you, kind: 'thought-reviewed', from: 'review', to: 'approved', what: `You approved ${part.title}: ${row.title}` });
    if (part.idx < lastIndex) {
      const nextIndex = part.idx + 1;
      setPart(db, gameId, row.id, nextIndex, { state: 'running' }, at);
      setRow(db, row, { state: 'running', part_index: nextIndex, turns: 0, reason: null, room }, at);
      const nextTitle = partRows(db, gameId, row.id).find((p) => p.idx === nextIndex)?.title ?? '';
      mirror(db, gameId, row, 'running', `Working on: ${nextTitle}`, at);
      queueThought(db, row, at, 'approved', `Approved ${part.title}, next is ${nextTitle}: ${row.title}`);
      return { value: { thought: assemble(db, gameId, row.id), next: 'continue' as NextStep }, changed: true };
    }
    setRow(db, row, { state: 'applying', reason: null }, at);
    mirror(db, gameId, row, 'applying', row.worker === 'session' ? FINISHING : 'Applying: running the checks and merging', at);
    queueThought(db, row, at, 'finish', `Approved the last part, now finish it: ${row.title}`);
    return { value: { thought: assemble(db, gameId, row.id), next: 'apply' as NextStep }, changed: true };
  });
}

export function cancelThought(gameId: string, id: string, opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return run(gameId, opts, (db, at) => {
    const row = mustRow(db, gameId, id);
    mustLive(row);
    setRow(db, row, { state: 'cancelled' }, at);
    mirror(db, gameId, row, 'cancelled', 'Cancelled by you', at);
    appendHistory(db, gameId, at, { who: DECIDED_BY_OWNER, kind: 'thought-ended', from: row.state, to: 'cancelled', what: `Thought cancelled: ${row.title}` });
    queueThought(db, row, at, 'cancelled', `Cancelled, stop working on it: ${row.title}`);
    return { value: { thought: assemble(db, gameId, row.id) }, changed: true };
  });
}

/**
 * Resume on a SESSION thought. Stuck or interrupted: running again, or applying when its last part is approved, and the
 * session is told. Running or applying with every message read (`canTellSessionAgain`): told again, nothing else moves,
 * so a sent-back part keeps its note. A `poof` thought resumes through the runner.
 */
export function resumeSessionThought(gameId: string, id: string, opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  // Overdue items expire first (its own write): a message nobody will read does not count as waiting.
  const exp = expireInbox(opts.now ?? new Date(), { ...opts, gameId });
  if (!exp.ok) return exp;
  return run(gameId, opts, (db, at) => {
    const row = mustRow(db, gameId, id);
    if (row.worker !== 'session') refuse(`thought ${row.id} is worked by Poof's own run`, 409);
    if (row.state === 'running' || row.state === 'applying') {
      if (!canTellSessionAgain(db, row)) refuse('your session has not read the last message yet', 409);
      const applied = `Told your session again: ${row.title}`;
      setRow(db, row, {}, at);
      appendHistory(db, gameId, at, { who: DECIDED_BY_OWNER, kind: 'thought-reviewed', what: applied });
      queueThought(db, row, at, 'resumed', applied);
      return { value: { thought: assemble(db, gameId, row.id) }, changed: true };
    }
    if (row.state !== 'stuck' && row.state !== 'interrupted') refuse(`only a stuck or interrupted thought can be resumed (this one is ${row.state})`, 409);
    const parts = partRows(db, gameId, row.id);
    const part = parts.find((p) => p.idx === row.part_index);
    const finishing = row.part_index === parts[parts.length - 1]?.idx && part?.state === 'approved';
    const state: ThoughtState = finishing ? 'applying' : 'running';
    if (!finishing) setPart(db, gameId, row.id, row.part_index, { state: 'running' }, at);
    setRow(db, row, { state, reason: null }, at);
    mirror(db, gameId, row, state, finishing ? FINISHING : `Waiting for your session: ${part?.title ?? ''}`, at);
    appendHistory(db, gameId, at, { who: DECIDED_BY_OWNER, kind: 'thought-reviewed', from: row.state, to: state, what: `You resumed: ${row.title}` });
    queueThought(db, row, at, 'resumed', `Resumed: ${row.title}`);
    return { value: { thought: assemble(db, gameId, row.id) }, changed: true };
  });
}

/** What the read-only look at the game's repository found for a finish report (`sessionFinish.ts`). */
export interface FinishedCommit {
  /** The commit reachable from HEAD; null when the folder is not a git repository, or a check failed. */
  commit: string | null;
}

const shortCommand = (c: string) => (c.length > 120 ? `${c.slice(0, 117)}...` : c);

/**
 * A session thought's end (`finishThought`), after `sessionFinish.ts` looked at the repository. Every check of the
 * recipe must be reported. A failed one stops the thought (`stuck`, a reason `applyStopOf` reads as `gate`); all passed
 * is `done`. The checks are the session's own report: the history says so, and no evidence is written.
 */
export function finishSessionThought(gameId: string, body: FinishThoughtBody, found: FinishedCommit, opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return run(gameId, opts, (db, at) => {
    const b = parsed(FinishThoughtBodySchema, body);
    const who = byOf(b.by);
    const row = finishableRow(db, gameId, b.thoughtId);
    const checks = b.checks ?? [];
    const failed = checks.find((c) => !c.passed);
    if (failed) {
      const head = `gate \`${shortCommand(failed.command)}\` failed in your session`;
      const reason = boundedReason(head, failed.output ?? '', 'Resume asks the session again, or send the last part back with a note');
      setRow(db, row, { state: 'stuck', reason }, at);
      mirror(db, gameId, row, 'stuck', reason, at);
      appendHistory(db, gameId, at, { who, kind: 'thought-part', from: row.state, to: 'stuck', what: `Thought stuck, it needs you: ${row.title} (${reason})` });
      return { value: { thought: assemble(db, gameId, row.id) }, changed: true };
    }
    const named = found.commit ? `Commit ${found.commit.slice(0, 12)} is in the game.` : 'No commit could be named.';
    const ran = checks.length
      ? `Checks as the session reported them, not run by Poof: ${checks.map((c) => `\`${shortCommand(c.command)}\` passed`).join(', ')}.`
      : 'The recipe names no checks.';
    setRow(db, row, { state: 'done', reason: null }, at);
    mirror(db, gameId, row, 'done', `Finished by your session. ${named}`, at);
    appendHistory(db, gameId, at, { who, kind: 'thought-ended', from: row.state, to: 'done', what: `Thought finished: ${row.title}. ${named} ${ran}` });
    return { value: { thought: assemble(db, gameId, row.id) }, changed: true };
  });
}

/** The session thought a finish report may end: approved to the last part, with every recipe check reported. */
function finishableRow(db: Database.Database, gameId: string, thoughtId: string): ThoughtRow {
  const row = mustRow(db, gameId, thoughtId);
  mustLive(row);
  if (row.worker !== 'session') refuse(`thought ${row.id} is worked by Poof's own run, which finishes it itself`, 409);
  if (row.state !== 'applying') refuse(`thought ${row.id} is ${row.state}; finishThought is for after the owner approved the last part`, 409);
  return row;
}

/** A read before the git look: refuses what no commit could make finishable, and names the checks still unreported. */
export function finishRefusal(gameId: string, body: FinishThoughtBody, opts: WriteOpts = {}): WriteResult<{ failed: boolean; createdAt: string }> {
  return run(gameId, opts, (db) => {
    const b = parsed(FinishThoughtBodySchema, body);
    byOf(b.by);
    const row = finishableRow(db, gameId, b.thoughtId);
    const reported = new Set((b.checks ?? []).map((c) => c.command.trim()));
    const missing = (storedRecipe(row)?.apply.gates ?? []).filter((g) => !reported.has(g.trim()));
    const failed = (b.checks ?? []).some((c) => !c.passed);
    if (missing.length && !failed) refuse(`report every check of the recipe; missing: ${missing.map((g) => `\`${g}\``).join(', ')}`);
    return { value: { failed, createdAt: row.created_at }, changed: false };
  });
}

/* ------------------------------------------------------------ agent ops */

/** The live thought and its current part, which must be being worked (`running` or `sent-back`). */
function workedPart(db: Database.Database, gameId: string, thoughtId: string, partIndex: number): { row: ThoughtRow; part: ThoughtPartRow } {
  const row = mustRow(db, gameId, thoughtId);
  mustLive(row);
  const part = partRows(db, gameId, row.id).find((p) => p.idx === row.part_index);
  if (partIndex !== row.part_index || (part?.state !== 'running' && part?.state !== 'sent-back')) {
    refuse(`part ${partIndex} is not being worked (the current part is ${row.part_index}, ${part?.state ?? 'missing'})`, 409);
  }
  return { row, part };
}

/**
 * Agent op `submitPart`: the current part's items; a `review` part -> `review` (thought `review`), an `auto` part ->
 * `approved` and the next part `running` (`continue`; an interrupted `poof` thought stays interrupted: `wait`).
 */
export function submitPart(gameId: string, body: SubmitPartBody, opts: WriteOpts = {}): WriteResult<{ thought: Thought; next: NextStep }> {
  return run(gameId, opts, (db, at) => {
    const b = parsed(SubmitPartBodySchema, body);
    const who = byOf(b.by);
    const { row, part } = workedPart(db, gameId, b.thoughtId, b.partIndex);
    const spec = specOf(row, part.idx);
    if (!spec) refuse(`thought ${row.id} has no recipe part ${part.idx}`, 500);
    if (row.fitting && part.idx === 0 && !storedRecipe(row)) refuse('store the fitted recipe with setRecipe before you submit part 0', 409);
    const expected = spec.produces.map((p) => p.id);
    const ids = b.items.map((i) => i.id);
    const unknown = ids.filter((i) => !expected.includes(i));
    const dup = ids.filter((i, n) => ids.indexOf(i) !== n);
    const missing = expected.filter((e) => !ids.includes(e));
    if (unknown.length || dup.length || missing.length) {
      refuse(`items must be exactly the part's: ${expected.join(', ')}`
        + `${unknown.length ? `; unknown ${unknown.join(', ')}` : ''}${dup.length ? `; repeated ${dup.join(', ')}` : ''}${missing.length ? `; missing ${missing.join(', ')}` : ''}`);
    }
    const wrongType = b.items.filter((i) => spec.produces.find((p) => p.id === i.id)?.type !== i.type);
    if (wrongType.length) refuse(`wrong type for ${wrongType.map((i) => `${i.id} (expected ${spec.produces.find((p) => p.id === i.id)?.type})`).join(', ')}`);
    const prePicked = b.items.filter((i) => i.picked !== undefined);
    if (prePicked.length) refuse(`only the owner picks: leave \`picked\` out of ${prePicked.map((i) => i.id).join(', ')}`);
    const noVariants = b.items.filter((i) => spec.produces.find((p) => p.id === i.id)?.pick && !i.variants && !i.explorationId);
    if (noVariants.length) refuse(`these items are picks: give them variants (or an explorationId): ${noVariants.map((i) => i.id).join(', ')}`);
    const title = b.title?.trim() || undefined;
    const name = title ?? row.title;
    // Only the owner's review can record a pick.
    const items = b.items.map((item) => {
      const submitted = { ...item };
      delete submitted.picked;
      return submitted;
    });
    if (spec.gate === 'review') {
      setPart(db, gameId, row.id, part.idx, { state: 'review', items }, at);
      setRow(db, row, { state: 'review', title, reason: null }, at);
      mirror(db, gameId, row, 'review', `Waiting for your review: ${part.title}`, at);
      appendHistory(db, gameId, at, { who, kind: 'thought-part', from: part.state, to: 'review', what: `Part ready for your review: ${labels(b.items)} (${name})` });
      return { value: { thought: assemble(db, gameId, row.id), next: 'wait' as NextStep }, changed: true };
    }
    const nextIndex = part.idx + 1;
    const next = partRows(db, gameId, row.id).find((p) => p.idx === nextIndex);
    if (!next) refuse(`part ${part.idx} runs on by itself but no part follows it (a recipe must end in review)`, 500);
    setPart(db, gameId, row.id, part.idx, { state: 'approved', items }, at);
    setPart(db, gameId, row.id, nextIndex, { state: 'running' }, at);
    // A session of Poof's own run that outlived a restart: its part is kept, but no run is there to start the next one,
    // and a thought that reads `running` can not be resumed. It keeps waiting for the owner's Resume.
    const orphan = row.worker !== 'session' && row.state !== 'running';
    const state = orphan ? row.state as ThoughtState : 'running';
    setRow(db, row, { state, part_index: nextIndex, turns: 0, title, ...(orphan ? {} : { reason: null }) }, at);
    mirror(db, gameId, row, state, orphan ? `Waits for Resume, next is: ${next.title}` : `Working on: ${next.title}`, at);
    appendHistory(db, gameId, at, { who, kind: 'thought-part', from: part.state, to: 'approved', what: `Part done: ${part.title}, next ${next.title}${orphan ? ' when you press Resume' : ''} (${name})` });
    return { value: { thought: assemble(db, gameId, row.id), next: (orphan ? 'wait' : 'continue') as NextStep }, changed: true };
  });
}

/** Agent op `thoughtProgress`: a heartbeat note mirrored to the Daily run entry; never a state change, no history line. */
export function thoughtProgress(gameId: string, body: ThoughtProgressBody, opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return run(gameId, opts, (db, at) => {
    const b = parsed(ThoughtProgressBodySchema, body);
    if (b.by !== undefined) byOf(b.by);
    const row = mustRow(db, gameId, b.thoughtId);
    mustLive(row);
    setRow(db, row, {}, at);
    mirror(db, gameId, row, row.state as ThoughtState, b.note.trim(), at);
    return { value: { thought: assemble(db, gameId, row.id) }, changed: true };
  });
}

/** Agent op `setRecipe`: the recipe fitted to the game, stored on the thought until part 0 is approved. */
export function setRecipe(gameId: string, body: SetRecipeBody, opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return run(gameId, opts, (db, at) => {
    const b = parsed(SetRecipeBodySchema, body);
    if (b.by !== undefined) byOf(b.by);
    const row = mustRow(db, gameId, b.thoughtId);
    if (!row.fitting) refuse(`thought ${row.id} already follows the game's recipe; setRecipe is for part 0 of a fit`, 409);
    workedPart(db, gameId, row.id, 0);
    if (b.recipe.kind !== row.kind) refuse(`the recipe is for ${b.recipe.kind}, the thought is ${row.kind}`);
    setRow(db, row, { recipe_json: JSON.stringify(b.recipe) }, at);
    return { value: { thought: assemble(db, gameId, row.id) }, changed: true };
  });
}

/* ------------------------------------------------------------ the runner's door */

/** Whether a problem the runner opened is still open; undefined when there is none with that id. */
export function problemStatus(gameId: string, problemId: string, opts: WriteOpts = {}): 'open' | 'fixed' | undefined {
  const row = dbOf(opts).prepare('SELECT status FROM gs_problems WHERE game_id = ? AND id = ?').get(gameId, problemId) as { status: 'open' | 'fixed' } | undefined;
  return row?.status;
}

/** The runner's private state of a thought (never in the snapshot). */
export interface ThoughtRunState {
  recipe: Recipe | null;
  sessionId?: string;
  worktree?: string;
  /** Agent turns spent on the current part. */
  turns: number;
  /** The agent session that runs now, or the one a Poof restart left running. */
  process?: RunProcess;
}

export function getRunState(gameId: string, id: string, opts: WriteOpts = {}): ThoughtRunState | undefined {
  const row = readRow(dbOf(opts), gameId, id);
  if (!row) return undefined;
  return {
    recipe: storedRecipe(row),
    ...(row.session_id ? { sessionId: row.session_id } : {}),
    ...(row.worktree ? { worktree: row.worktree } : {}),
    turns: row.turns,
    ...(row.pid !== null && row.pid_started_at !== null ? { process: { pid: row.pid, startedAt: row.pid_started_at } } : {}),
  };
}

/** The turn budget of a thought's current part (`budgetTurns`, else `RECIPE_DEFAULT_BUDGET`). */
export function partBudget(gameId: string, id: string, opts: WriteOpts = {}): number {
  const row = readRow(dbOf(opts), gameId, id);
  return (row && specOf(row, row.part_index)?.budgetTurns) || RECIPE_DEFAULT_BUDGET;
}

/** The runner moves a thought: state, reason, branch, session, worktree, turns, the current part's state. History line on a state change. */
export interface ThoughtPatch {
  state?: ThoughtState;
  reason?: string | null;
  branch?: string;
  /** Null when its conversation is gone: the next turn starts a new one. */
  sessionId?: string | null;
  worktree?: string;
  turns?: number;
  /** The session's process; null once it ended. */
  process?: RunProcess | null;
  partState?: PartState;
  /** What the Daily run entry says now, when the state does not change. */
  note?: string;
  /** What changed outside the thought's folder while the current part was made: its review card says it. */
  outside?: string;
}

const RUNNER = 'Poof';

function patchLine(state: ThoughtState, title: string, reason: string | undefined): { kind: 'thought-ended' | 'thought-part'; what: string } {
  const why = reason ? ` (${reason})` : '';
  switch (state) {
    case 'done': return { kind: 'thought-ended', what: `Thought merged: ${title}` };
    case 'failed': return { kind: 'thought-ended', what: `Thought failed: ${title}${why}` };
    case 'cancelled': return { kind: 'thought-ended', what: `Thought cancelled: ${title}` };
    case 'stuck': return { kind: 'thought-part', what: `Thought stuck, it needs you: ${title}${why}` };
    case 'interrupted': return { kind: 'thought-part', what: `Thought interrupted, press Resume: ${title}${why}` };
    case 'applying': return { kind: 'thought-part', what: `Applying: ${title}` };
    case 'review': return { kind: 'thought-part', what: `Waiting for your review: ${title}` };
    default: return { kind: 'thought-part', what: `Thought running again: ${title}` };
  }
}

export function patchThought(gameId: string, id: string, patch: ThoughtPatch, opts: WriteOpts = {}): WriteResult<{ thought: Thought }> {
  return run(gameId, opts, (db, at) => {
    const row = mustRow(db, gameId, id);
    mustLive(row);
    const p = patch ?? {};
    if (p.turns !== undefined && (!Number.isInteger(p.turns) || p.turns < 0)) refuse('turns must be a whole number >= 0');
    if (p.reason !== undefined && p.reason !== null && (typeof p.reason !== 'string' || p.reason.length > 400)) refuse('reason must be at most 400 characters');
    if (p.branch !== undefined && (typeof p.branch !== 'string' || !p.branch || p.branch.length > 120)) refuse('branch must be 1..120 characters');
    const rowPatch: RowPatch = {
      state: p.state, reason: p.reason === undefined ? undefined : (p.reason?.trim() || null), branch: p.branch,
      session_id: p.sessionId, worktree: p.worktree, turns: p.turns,
      ...(p.process !== undefined ? { pid: p.process?.pid ?? null, pid_started_at: p.process?.startedAt ?? null } : {}),
    };
    setRow(db, row, rowPatch, at);
    if (p.partState !== undefined) setPart(db, gameId, row.id, row.part_index, { state: p.partState }, at);
    const thought = assemble(db, gameId, row.id);
    if (p.outside !== undefined) {
      const part = partRows(db, gameId, row.id).find((x) => x.idx === row.part_index) ?? refuse(`thought ${row.id} has no current part`, 500);
      setPart(db, gameId, row.id, part.idx, { items: withOutsideNote(parseJson<ThoughtItem[]>(part.items_json) ?? [], p.outside) }, at);
    }
    if (p.note && (p.state === undefined || p.state === row.state)) mirror(db, gameId, row, row.state as ThoughtState, p.note, at);
    if (p.state !== undefined && p.state !== row.state) {
      const reason = rowPatch.reason ?? undefined;
      const line = patchLine(p.state, row.title, reason);
      const part = thought.parts.find((x) => x.index === thought.partIndex);
      const note = p.state === 'review' ? `Waiting for your review: ${part?.title ?? ''}`
        : p.state === 'running' ? `Working on: ${part?.title ?? ''}`
          : line.what;
      mirror(db, gameId, row, p.state, note, at);
      appendHistory(db, gameId, at, { who: RUNNER, kind: line.kind, from: row.state, to: p.state, what: line.what });
    }
    return { value: { thought }, changed: true };
  });
}
