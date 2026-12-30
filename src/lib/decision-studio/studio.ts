/**
 * Server-only: the Decision Studio service (`pof.studio/1`). Routes, the pof-mcp `decide` tools (through the routes)
 * and the page all go through these functions; the wire types are `./types.ts`.
 *
 *  - `openExploration`  opens one exploration per (game, decision) at a time.
 *  - `addRound`         adds a round of variants (the agent, a finished council run, or the owner's override). A
 *                       variant's files live in the round folder (`./fileArea.ts`); `copyFrom` brings them in.
 *  - `submit`           the page's batch: verdicts and notes, then at most one of pick / override / more.
 *                       `finish: 'kept'` ends the question with every option marked keep (`./kept.ts`).
 *                       A pick writes the decision's answer through the owner door (`recordOwnerAction`, kind
 *                       `answer`) in the same transaction, so the Floor Plan and the agent's inbox see it.
 *                       `more` with a council preset starts a council run into the next round's folder; without one
 *                       it queues a `studio_requests` row for the chat agent. A note with none of pick / override /
 *                       more on an exploring decision also queues a request (direction = the note): the page's dock
 *                       is note-only, and the agent decides what the note asks for.
 *  - `syncRounds`       turns finished Studio-origin council runs into rounds (called on every list).
 *  - `listExplorations` hides `source` on blind rounds until the exploration is picked or set aside.
 *  - `listAnswers`      the agent's one place to gather: per exploration changed since a time, the pick, override,
 *                       owner note(s), verdicts with notes and pending "more" requests.
 *
 * Every write tells the open page after it committed (`announce`); a read that lands nothing tells nobody.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { logger } from '@/lib/logger';
import { publishStatusChanged } from '@/lib/game-status/events';
import { hideMakers } from '@/lib/council/makerNames';
import { labelFor } from '@/lib/council/presets';
import type { CouncilRun, CouncilRunInput, OutputKind } from '@/lib/council/types';
import { isWellFormedGameId } from '@/lib/games/types';
import { TEXT_MAX, isKnownDimension, recordOwnerAction, retiredReason, unknownDimension } from '@/lib/game-status/writes';
import { RETIRED_DIMENSIONS, currentDimensionId } from '@pof-std/contracts';
import { presetSeats, readCouncilRun, revealCouncilRun, startCouncilRun, stopCouncilRun } from './councilPort';
import { councilPrompt } from './councilBrief';
import { pickStands } from './decisionNow';
import { keptAnswer, pickedIds } from './kept';
import { makersRevealed } from './makers';
import { copyInto, copySourceRoots, fileInsideDir, roundDir } from './fileArea';
import {
  getStudioDb, type CouncilRunRow, type ExplorationRow, type NoteRow, type RequestRow, type RoundRow, type VariantRow,
} from './studioDb';
import { queueNotice, supersedeNotices } from './ownerNotices';
import type {
  Exploration, ExplorationState, Round, StudioRequest, StudioSubmit, Variant, VariantVerdict,
} from './types';

// ── results ─────────────────────────────────────────────────────────────────────────────────────────────────

export type StudioStatus = 400 | 404 | 409 | 500;
export type StudioResult<T> = { ok: true; data: T } | { ok: false; error: string; status: StudioStatus };

class Refusal extends Error {
  constructor(message: string, readonly status: StudioStatus) { super(message); }
}
function refuse(msg: string, status: StudioStatus = 400): never { throw new Refusal(msg, status); }

function guard<T>(fn: () => T, failed = 'studio write failed, nothing was changed'): StudioResult<T> {
  try {
    return { ok: true, data: fn() };
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, error: e.message, status: e.status };
    logger.error(`[studio] ${failed}:`, e);
    return { ok: false, error: `${failed}: ${e instanceof Error ? e.message : String(e)}`, status: 500 };
  }
}

// ── limits and vocab ────────────────────────────────────────────────────────────────────────────────────────

export const OUTPUT_KINDS: readonly OutputKind[] = ['text', 'image', 'spike'];
export const VERDICTS: readonly VariantVerdict[] = ['none', 'keep', 'drop'];
export const ROUND_BY = ['agent', 'council', 'owner'] as const;
export const SUMMARY_MAX = 600;
export const BODY_MAX = 20_000;
export const NOTE_MAX = 2000;
export const DIRECTION_MAX = 4000;
export const VARIANTS_MAX = 12;
export const FILES_MAX = 200;
export const STUDIO_ORIGIN_PREFIX = 'studio:';

const newId = (prefix: string) => `${prefix}-${randomUUID().replace(/-/g, '').slice(0, 12)}`;

function str(v: unknown, field: string, max: number, required: true): string;
function str(v: unknown, field: string, max: number, required?: false): string | undefined;
function str(v: unknown, field: string, max: number, required = false): string | undefined {
  if (v === undefined || v === null) return required ? refuse(`${field} is required`) : undefined;
  if (typeof v !== 'string') return refuse(`${field} must be a string`);
  const t = v.trim();
  if (!t) return required ? refuse(`${field} is required`) : undefined;
  if (t.length > max) return refuse(`${field} is longer than ${max} characters`);
  return t;
}

function gameOf(gameId: string): void {
  if (!isWellFormedGameId(gameId)) refuse(`"${gameId}" is not a game id`, 404);
}

// ── reads ───────────────────────────────────────────────────────────────────────────────────────────────────

function parseJson<T>(raw: string | null): T | undefined {
  if (!raw) return undefined;
  try { return JSON.parse(raw) as T; } catch { return undefined; }
}

function toVariant(r: VariantRow, showSource: boolean): Variant {
  const files = parseJson<string[]>(r.files_json);
  const source = showSource ? parseJson<Variant['source']>(r.source_json) : undefined;
  return {
    id: r.id, roundId: r.round_id, label: r.label, kind: r.kind as OutputKind, summary: r.summary,
    ...(r.body ? { body: r.body } : {}),
    ...(files && files.length ? { files } : {}),
    ...(source ? { source } : {}),
    verdict: r.verdict as VariantVerdict,
    ...(r.note ? { note: r.note } : {}),
    ...(r.recommended === 1 ? { recommended: true } : {}),
  };
}

function toExploration(db: Database.Database, e: ExplorationRow): Exploration {
  const revealed = makersRevealed(e.state);
  const rounds = db.prepare('SELECT * FROM studio_rounds WHERE exploration_id = ? ORDER BY n').all(e.id) as RoundRow[];
  const variantsOf = db.prepare('SELECT * FROM studio_variants WHERE round_id = ? ORDER BY position');
  return {
    id: e.id, gameId: e.game_id, dimension: e.dimension, question: e.question, state: e.state as ExplorationState,
    createdAt: e.created_at, updatedAt: e.updated_at,
    rounds: rounds.map((r): Round => ({
      id: r.id, explorationId: r.exploration_id, n: r.n, direction: r.direction,
      ...(r.council_run_id ? { councilRunId: r.council_run_id } : {}),
      by: r.by as Round['by'], blind: r.blind === 1, createdAt: r.created_at,
      // Blind until pick: who made a variant stays hidden while the round is blind and the question is open.
      variants: (variantsOf.all(r.id) as VariantRow[]).map((v) => toVariant(v, revealed || r.blind !== 1)),
    })),
    ...(e.picked_variant_id ? { pickedVariantId: e.picked_variant_id } : {}),
    ...(pickedIds(e).length > 1 ? { pickedVariantIds: pickedIds(e) } : {}),
    ...(e.owner_note ? { ownerNote: e.owner_note } : {}),
  };
}

function explorationRow(db: Database.Database, gameId: string, explorationId: unknown): ExplorationRow {
  if (typeof explorationId !== 'string' || !explorationId) refuse('explorationId is required');
  const row = db.prepare('SELECT * FROM studio_explorations WHERE id = ? AND game_id = ?').get(explorationId, gameId) as ExplorationRow | undefined;
  return row ?? refuse(`no exploration ${explorationId} for ${gameId}`, 404);
}

/** The committed facts of a game changed: the open page reads again. Inside a transaction the outer write says it. */
function announce(gameId: string, at: Date = new Date()): void {
  if (!getStudioDb().inTransaction) publishStatusChanged(gameId, at.toISOString());
}

/** Every exploration of a game, newest first (after landing any finished council runs). */
export function listExplorations(gameId: string, filter: { dimension?: string } = {}): Exploration[] {
  if (!isWellFormedGameId(gameId)) return [];
  syncRounds(gameId);
  const db = getStudioDb();
  const rows = (filter.dimension
    ? db.prepare('SELECT * FROM studio_explorations WHERE game_id = ? AND dimension = ? ORDER BY created_at DESC, rowid DESC').all(gameId, filter.dimension)
    : db.prepare('SELECT * FROM studio_explorations WHERE game_id = ? ORDER BY created_at DESC, rowid DESC').all(gameId)) as ExplorationRow[];
  return rows.map((r) => toExploration(db, r));
}

// ── open ────────────────────────────────────────────────────────────────────────────────────────────────────

export function openExploration(gameId: string, asked: string, question: string, opts: { now?: Date; by?: unknown } = {}): StudioResult<Exploration> {
  const res = guard(() => {
    gameOf(gameId);
    if (asked in RETIRED_DIMENSIONS) refuse(retiredReason(asked));
    // A renamed id means its new one, as in the status writes.
    const dimension = typeof asked === 'string' ? currentDimensionId(asked) : asked;
    if (!isKnownDimension(dimension)) refuse(unknownDimension(asked));
    const q = str(question, 'question', DIRECTION_MAX, true);
    const by = str(opts.by, 'by', 120);
    const db = getStudioDb();
    const at = (opts.now ?? new Date()).toISOString();
    return db.transaction(() => {
      const open = db.prepare(`SELECT id FROM studio_explorations WHERE game_id = ? AND dimension = ? AND state = 'exploring'`)
        .get(gameId, dimension) as { id: string } | undefined;
      if (open) refuse(`${dimension} already has an open exploration (${open.id}); add a round to it or settle it first`, 409);
      const id = newId('ex');
      db.prepare(`INSERT INTO studio_explorations (id, game_id, dimension, question, state, picked_variant_id, created_at, updated_at, opened_by)
        VALUES (?, ?, ?, ?, 'exploring', NULL, ?, ?, ?)`).run(id, gameId, dimension, q, at, at, by ?? null);
      return toExploration(db, explorationRow(db, gameId, id));
    }).immediate();
  });
  if (res.ok) announce(gameId, opts.now);
  return res;
}

// ── rounds ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface VariantInput {
  kind: OutputKind;
  summary: string;
  body?: string;
  /** Relative to the variant's folder when `copyFrom` is given, else to the round folder. */
  files?: string[];
  /** Absolute files or folders inside the game folder or the file area, copied into `<round>/<label>/`. */
  copyFrom?: string[];
  source?: { seat: string; model: string; effort?: string };
  /** The agent's recommendation among the round's options. */
  recommended?: boolean;
}

export interface RoundInput {
  direction: string;
  by: Round['by'];
  blind?: boolean;
  councilRunId?: string;
  variants: VariantInput[];
}

interface CleanVariant {
  kind: OutputKind; summary: string; body?: string; files?: string[]; copyFrom?: string[];
  source?: { seat: string; model: string; effort?: string };
  recommended?: boolean;
}

function cleanVariant(v: unknown, i: number): CleanVariant {
  if (!v || typeof v !== 'object' || Array.isArray(v)) refuse(`variants[${i}] must be an object`);
  const o = v as Record<string, unknown>;
  const kind = o.kind as OutputKind;
  if (!OUTPUT_KINDS.includes(kind)) refuse(`variants[${i}].kind must be one of ${OUTPUT_KINDS.join(', ')}`);
  const summary = str(o.summary, `variants[${i}].summary`, SUMMARY_MAX, true);
  const body = str(o.body, `variants[${i}].body`, BODY_MAX);
  const list = (k: string): string[] | undefined => {
    const a = o[k];
    if (a === undefined || a === null) return undefined;
    if (!Array.isArray(a) || a.some((x) => typeof x !== 'string' || !x)) refuse(`variants[${i}].${k} must be a list of paths`);
    if (a.length > FILES_MAX) refuse(`variants[${i}].${k} has more than ${FILES_MAX} entries`);
    return (a as string[]).map((x) => x.replace(/\\/g, '/'));
  };
  const files = list('files');
  const copyFrom = list('copyFrom');
  let source: CleanVariant['source'];
  if (o.source !== undefined && o.source !== null) {
    const s = o.source as Record<string, unknown>;
    if (typeof s !== 'object' || typeof s.seat !== 'string' || typeof s.model !== 'string') refuse(`variants[${i}].source must be { seat, model, effort? }`);
    source = { seat: s.seat as string, model: s.model as string, ...(typeof s.effort === 'string' ? { effort: s.effort } : {}) };
  }
  if (o.recommended !== undefined && o.recommended !== null && typeof o.recommended !== 'boolean') refuse(`variants[${i}].recommended must be true or false`);
  return {
    kind, summary: summary.replace(/\s+/g, ' '), ...(body ? { body } : {}), ...(files ? { files } : {}), ...(copyFrom ? { copyFrom } : {}),
    ...(source ? { source } : {}), ...(o.recommended === true ? { recommended: true } : {}),
  };
}

/** Insert one round inside an open transaction. Files are already in place and checked. */
function insertRound(
  db: Database.Database, explorationId: string, roundId: string, at: string,
  r: { direction: string; by: Round['by']; blind: boolean; councilRunId?: string },
  variants: (CleanVariant & { label: string; files?: string[] })[],
): { roundId: string; n: number; variantIds: string[] } {
  const max = db.prepare('SELECT max(n) AS n FROM studio_rounds WHERE exploration_id = ?').get(explorationId) as { n: number | null };
  const n = (max.n ?? 0) + 1;
  db.prepare(`INSERT INTO studio_rounds (id, exploration_id, n, direction, council_run_id, by, blind, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(roundId, explorationId, n, r.direction, r.councilRunId ?? null, r.by, r.blind ? 1 : 0, at);
  const ins = db.prepare(`INSERT INTO studio_variants (id, round_id, position, label, kind, summary, body, files_json, source_json, verdict, note, recommended)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', NULL, ?)`);
  const variantIds = variants.map((v, i) => {
    const id = newId('v');
    ins.run(id, roundId, i, v.label, v.kind, v.summary, v.body ?? null, v.files && v.files.length ? JSON.stringify(v.files) : null,
      v.source ? JSON.stringify(v.source) : null, v.recommended ? 1 : 0);
    return id;
  });
  db.prepare('UPDATE studio_explorations SET updated_at = ? WHERE id = ?').run(at, explorationId);
  return { roundId, n, variantIds };
}

/**
 * Add a round to an open exploration. Files must already be in the round folder, or come in through `copyFrom`
 * (copied into `<round>/<label>/`). `opts.roundId` is for a council round whose folder was reserved at start.
 */
export function addRound(
  gameId: string, explorationId: string, input: RoundInput, opts: { now?: Date; roundId?: string; labels?: readonly string[] } = {},
): StudioResult<Exploration> & { leftOut?: string[] } {
  let createdDir: string | null = null;
  /** `<option>/<file>` of a copied folder that its name marks as a secret. */
  const leftOut: string[] = [];
  const res = guard(() => {
    gameOf(gameId);
    const db = getStudioDb();
    const ex = explorationRow(db, gameId, explorationId);
    if (ex.state !== 'exploring') refuse(`exploration ${ex.id} is ${ex.state}; rounds are added only while it is exploring`, 409);
    if (!input || typeof input !== 'object') refuse('body must be an object');
    const direction = str(input.direction, 'direction', DIRECTION_MAX, true);
    if (!ROUND_BY.includes(input.by)) refuse(`by must be one of ${ROUND_BY.join(', ')}`);
    if (input.blind !== undefined && typeof input.blind !== 'boolean') refuse('blind must be true or false');
    const councilRunId = str(input.councilRunId, 'councilRunId', 200);
    if (!Array.isArray(input.variants) || input.variants.length === 0) refuse('variants must be a non-empty list');
    if (input.variants.length > VARIANTS_MAX) refuse(`at most ${VARIANTS_MAX} variants per round`);
    const variants = input.variants.map((v, i) => ({ ...cleanVariant(v, i), label: opts.labels?.[i] ?? labelFor(i) }));

    const roundId = opts.roundId ?? newId('r');
    const dir = roundDir(gameId, ex.id, roundId);
    if (!fs.existsSync(dir)) { fs.mkdirSync(dir, { recursive: true }); createdDir = dir; }

    const roots = variants.some((v) => v.copyFrom) ? copySourceRoots(gameId) : [];
    const placed = variants.map((v) => {
      let files = v.files;
      if (v.copyFrom) {
        const copied = copyInto(v.copyFrom, path.join(dir, v.label), roots);
        if (!copied.ok) refuse(copied.error);
        leftOut.push(...(copied.skipped ?? []).map((f) => `${v.label}/${f}`));
        files = (files ?? copied.data).map((f) => `${v.label}/${f}`);
      }
      for (const f of files ?? []) {
        if (!fileInsideDir(dir, f)) refuse(`variant ${v.label}: ${f} is not a file in the round folder`);
      }
      if (v.kind === 'image' && !(files && files.length)) refuse(`variant ${v.label}: an image variant needs at least one file`);
      if (v.kind === 'spike' && !(files && files.length && /\.html?$/i.test(files[0]))) {
        refuse(`variant ${v.label}: a spike variant's first file must be its entry .html`);
      }
      return { ...v, ...(files ? { files } : {}) };
    });

    const at = (opts.now ?? new Date()).toISOString();
    return db.transaction(() => {
      const cur = explorationRow(db, gameId, ex.id);
      if (cur.state !== 'exploring') refuse(`exploration ${ex.id} is ${cur.state}; rounds are added only while it is exploring`, 409);
      insertRound(db, ex.id, roundId, at, { direction, by: input.by, blind: input.blind === true, ...(councilRunId ? { councilRunId } : {}) }, placed);
      return toExploration(db, explorationRow(db, gameId, ex.id));
    }).immediate();
  });
  if (!res.ok && createdDir) {
    try { fs.rmSync(createdDir, { recursive: true, force: true }); } catch { /* best effort */ }
  }
  if (res.ok) announce(gameId, opts.now);
  return res.ok && leftOut.length ? { ...res, leftOut } : res;
}

// ── submit ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface SubmitResult {
  exploration: Exploration;
  /** The status inbox item the pick wrote (the agent reads it next). */
  inboxId?: string;
  /** `more` with a preset: the council run started into the next round's folder. */
  councilRunId?: string;
  roundId?: string;
  /** `more` without a preset, or a note alone on an exploring decision: the request queued for the chat agent. */
  requestId?: string;
  /** Why `more` with a preset became a request: the council run did not start. */
  note?: string;
}

/**
 * The answer a pick writes: the variant's summary, the owner's note when one came with the pick
 * (`<summary> - owner note: <note>`), plus where it was picked. Fits the status text limit.
 */
export function pickAnswer(summary: string, dimension: string, n: number, label: string, note?: string): string {
  const tail = ` (picked in Decision Studio: ${dimension} round ${n} ${label})`;
  const head = note ? `${summary} - owner note: ${note.replace(/\s+/g, ' ')}` : summary;
  const room = TEXT_MAX - tail.length;
  const s = head.length > room ? `${head.slice(0, Math.max(0, room - 1))}…` : head;
  return `${s}${tail}`;
}

function keptImageRefs(gameId: string, ex: Exploration): string[] {
  const refs: string[] = [];
  for (const r of ex.rounds) {
    for (const v of r.variants) {
      if (v.verdict !== 'keep' || v.kind !== 'image') continue;
      for (const f of v.files ?? []) refs.push(path.join(roundDir(gameId, ex.id, r.id), ...f.split('/')));
    }
  }
  return refs.slice(0, 4);
}

interface CouncilPlan { input: CouncilRunInput; roundId: string; direction: string; blind: boolean }

/** Ids of the council runs still working on an exploration. */
function runningCouncilRuns(db: ReturnType<typeof getStudioDb>, explorationId: string): string[] {
  return (db.prepare(`SELECT run_id FROM studio_council_runs WHERE exploration_id = ? AND state = 'running'`).all(explorationId) as { run_id: string }[])
    .map((r) => r.run_id);
}

export function submit(gameId: string, s: StudioSubmit, opts: { now?: Date } = {}): StudioResult<SubmitResult> {
  let reveal: string[] = [];
  let stop: string[] = [];
  let council: CouncilPlan | null = null;
  /** The transaction changed a row: an empty submit tells the page nothing. */
  let wrote = false;
  const changes = () => (getStudioDb().prepare('SELECT total_changes() AS n').get() as { n: number }).n;
  const at = (opts.now ?? new Date()).toISOString();
  const res = guard((): SubmitResult => {
    gameOf(gameId);
    if (!s || typeof s !== 'object' || Array.isArray(s)) refuse('body must be a StudioSubmit object');
    const db = getStudioDb();
    const ex = explorationRow(db, gameId, s.explorationId);
    const verdicts = s.verdicts ?? [];
    if (!Array.isArray(verdicts)) refuse('verdicts must be a list');
    const override = str(s.override, 'override', TEXT_MAX);
    const pick = s.pickVariantId;
    if (pick !== undefined && (typeof pick !== 'string' || !pick)) refuse('pickVariantId must be a variant id');
    if (pick && override) refuse('give at most one of pickVariantId or override');
    if (s.more !== undefined && (pick || override)) refuse('more cannot be combined with a pick or an override');
    let more: { direction: string; preset?: string; kind?: OutputKind } | undefined;
    if (s.more !== undefined) {
      if (!s.more || typeof s.more !== 'object') refuse('more must be { direction, preset?, kind? }');
      const direction = str(s.more.direction, 'more.direction', DIRECTION_MAX, true);
      const preset = str(s.more.preset, 'more.preset', 200);
      if (s.more.kind !== undefined && !OUTPUT_KINDS.includes(s.more.kind)) refuse(`more.kind must be one of ${OUTPUT_KINDS.join(', ')}`);
      more = { direction, ...(preset ? { preset } : {}), ...(s.more.kind ? { kind: s.more.kind } : {}) };
    }
    const park = s.park;
    if (park !== undefined && typeof park !== 'boolean') refuse('park must be true or false');
    if (park !== undefined && (pick || override || more)) refuse('park cannot be combined with a pick, an override or more');
    const finish = s.finish;
    if (finish !== undefined && finish !== 'kept') refuse("finish must be 'kept'");
    if (finish && (pick || override || more || park !== undefined)) refuse('finishing with what you kept cannot be combined with a pick, an own answer, a new round or setting aside');
    if (finish && ex.state === 'parked') refuse(`exploration ${ex.id} is parked; take it up again before finishing`, 409);
    if (park === true && ex.state !== 'exploring') refuse(`exploration ${ex.id} is ${ex.state}; only an open one can be set aside`, 409);
    if (park === false) {
      if (ex.state !== 'parked') refuse(`exploration ${ex.id} is ${ex.state}; only one that was set aside can be taken up again`, 409);
      const open = db.prepare(`SELECT id FROM studio_explorations WHERE game_id = ? AND dimension = ? AND state = 'exploring'`).get(gameId, ex.dimension) as { id: string } | undefined;
      if (open) refuse(`${ex.dimension} already has an open exploration (${open.id}); settle it first`, 409);
    }
    // A picked question takes one thing more: the owner moving their pick (or making it the answer again).
    if ((override || more) && ex.state !== 'exploring') refuse(`exploration ${ex.id} is ${ex.state}; it takes verdicts, notes and a moved pick only`, 409);
    if (pick && ex.state === 'parked') refuse(`exploration ${ex.id} is parked; take it up again before picking`, 409);
    /** The question already ended with exactly these, and that is still the decision's answer. */
    const endedSo = (ids: readonly string[]) => ex.state === 'picked' && pickedIds(ex).length === ids.length
      && ids.every((id) => pickedIds(ex).includes(id)) && pickStands(db, gameId, ex);
    if (pick && endedSo([pick])) refuse('that option is already your pick and the recorded answer', 409);
    const note = str(s.note, 'note', NOTE_MAX);

    const inExploration = db.prepare(`SELECT v.*, r.n AS n FROM studio_variants v JOIN studio_rounds r ON r.id = v.round_id
      WHERE v.id = ? AND r.exploration_id = ?`);
    const variantOf = (id: unknown) => {
      if (typeof id !== 'string') refuse('variantId must be a string');
      return (inExploration.get(id, ex.id) as (VariantRow & { n: number }) | undefined) ?? refuse(`variant ${id} is not in exploration ${ex.id}`, 404);
    };
    const cleanVerdicts = verdicts.map((v, i) => {
      if (!v || typeof v !== 'object') refuse(`verdicts[${i}] must be { variantId, verdict, note? }`);
      variantOf(v.variantId);
      if (!VERDICTS.includes(v.verdict)) refuse(`verdicts[${i}].verdict must be one of ${VERDICTS.join(', ')}`);
      if (v.note !== undefined && typeof v.note !== 'string') refuse(`verdicts[${i}].note must be a string`);
      if (typeof v.note === 'string' && v.note.trim().length > NOTE_MAX) refuse(`verdicts[${i}].note is longer than ${NOTE_MAX} characters`);
      return v;
    });
    if (pick) variantOf(pick);
    // A run that already finished keeps its round; only one that is still working is stopped by the pick below.
    if (pick || override || park || finish) syncRounds(gameId, opts.now);

    let presetSeatList: ReturnType<typeof presetSeats> = null;
    if (more?.preset) {
      presetSeatList = presetSeats(more.preset);
      if (!presetSeatList) refuse(`unknown council preset ${JSON.stringify(more.preset)}`);
      // Seats are paid: a double click or a second tab must not start the same council twice. Land a finished run first,
      // so only one that is still working stands in the way.
      syncRounds(gameId, opts.now);
      if (runningCouncilRuns(db, ex.id).length) refuse('the council is already working on this decision; wait for its round, then ask for more', 409);
    }

    return db.transaction((): SubmitResult => {
      const before = changes();
      const out: Omit<SubmitResult, 'exploration'> = {};
      const setVerdict = db.prepare('UPDATE studio_variants SET verdict = ? WHERE id = ?');
      const setNote = db.prepare('UPDATE studio_variants SET note = ? WHERE id = ?');
      /** The options whose mark or note this submit really changed: saving what is already there tells the agent nothing. */
      const marked: string[] = [];
      for (const v of cleanVerdicts) {
        const cur = variantOf(v.variantId);
        if (cur.verdict !== v.verdict || (v.note !== undefined && (v.note.trim() || null) !== cur.note)) marked.push(v.variantId);
        setVerdict.run(v.verdict, v.variantId);
        if (v.note !== undefined) setNote.run(v.note.trim() || null, v.variantId);
      }
      if (note) {
        // Latest wins on the exploration; every note stays in `studio_notes` with what it was sent with.
        const withKind = override ? 'override' : pick || finish ? 'pick' : more ? 'more' : park !== undefined ? 'park' : 'note';
        db.prepare('UPDATE studio_explorations SET owner_note = ? WHERE id = ?').run(note, ex.id);
        db.prepare(`INSERT INTO studio_notes (id, game_id, exploration_id, note, with_kind, created_at) VALUES (?, ?, ?, ?, ?, ?)`)
          .run(newId('n'), gameId, ex.id, note, withKind, at);
      }

      let pickedId = pick;
      if (override) {
        const roundId = newId('r');
        const { variantIds } = insertRound(db, ex.id, roundId, at, { direction: 'The owner\'s own answer', by: 'owner', blind: false },
          [{ kind: 'text', summary: override.replace(/\s+/g, ' ').slice(0, SUMMARY_MAX), ...(override.length > SUMMARY_MAX || /\n/.test(override) ? { body: override } : {}), label: 'A' }]);
        pickedId = variantIds[0];
      }

      /** Set when several were kept; one kept is a pick like any other. */
      let kept: (VariantRow & { n: number })[] | undefined;
      if (finish) {
        const rows = db.prepare(`SELECT v.*, r.n AS n FROM studio_variants v JOIN studio_rounds r ON r.id = v.round_id
          WHERE r.exploration_id = ? AND v.verdict = 'keep' ORDER BY r.n, v.position`).all(ex.id) as (VariantRow & { n: number })[];
        if (!rows.length) refuse('nothing is marked keep: keep the options you want first, then finish');
        if (endedSo(rows.map((r) => r.id))) refuse(rows.length === 1 ? 'that option is already your pick and the recorded answer' : 'those are already what you kept and the recorded answer', 409);
        pickedId = rows[0].id;
        if (rows.length > 1) kept = rows;
      }

      if (pickedId) {
        const v = variantOf(pickedId);
        // An override is the owner's own words, written as the round's one variant; it is picked like any other.
        const value = kept ? keptAnswer(kept, ex.dimension, note)
          : pickAnswer(override ? override.replace(/\s+/g, ' ') : v.summary, ex.dimension, v.n, v.label, note);
        db.prepare(`UPDATE studio_explorations SET state = 'picked', picked_variant_id = ?, picked_ids_json = ?, updated_at = ? WHERE id = ?`)
          .run(pickedId, kept ? JSON.stringify(kept.map((k) => k.id)) : null, at, ex.id);
        // Nested in this transaction: the owner door commits with the pick or not at all.
        const r = recordOwnerAction(gameId, { kind: 'answer', dimension: ex.dimension, value }, { now: new Date(at) });
        if (!r.ok) refuse(`the pick was not recorded: ${r.error}`, r.status);
        out.inboxId = r.data.inboxId;
        db.prepare('UPDATE studio_explorations SET pick_inbox_id = ? WHERE id = ?').run(r.data.inboxId, ex.id);
        // The decision is made: a run still working on it could only bring a round that is refused, so it is stopped.
        stop = runningCouncilRuns(db, ex.id);
        db.prepare(`UPDATE studio_council_runs SET state = 'failed', note = 'stopped: the decision was made', settled_at = ? WHERE exploration_id = ? AND state = 'running'`).run(at, ex.id);
        reveal = (db.prepare('SELECT council_run_id FROM studio_rounds WHERE exploration_id = ? AND council_run_id IS NOT NULL').all(ex.id) as { council_run_id: string }[])
          .map((x) => x.council_run_id);
      } else if (park !== undefined) {
        db.prepare('UPDATE studio_explorations SET state = ?, updated_at = ? WHERE id = ?').run(park ? 'parked' : 'exploring', at, ex.id);
        if (park) {
          stop = runningCouncilRuns(db, ex.id);
          db.prepare(`UPDATE studio_council_runs SET state = 'failed', note = 'stopped: the question was set aside', settled_at = ? WHERE exploration_id = ? AND state = 'running'`).run(at, ex.id);
        }
      } else if (more && !more.preset) {
        const id = newId('rq');
        db.prepare(`INSERT INTO studio_requests (id, game_id, exploration_id, direction, kind, state, created_at, settled_at, note)
          VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL, NULL)`).run(id, gameId, ex.id, more.direction, more.kind ?? null, at);
        out.requestId = id;
      } else if (note && !more && ex.state === 'exploring') {
        // A note with no pick is also a request for the agent (the page's dock is note-only): the agent works out the
        // scope it implies - another round, the owner's own answer, or a question back.
        const id = newId('rq');
        db.prepare(`INSERT INTO studio_requests (id, game_id, exploration_id, direction, kind, state, created_at, settled_at, note)
          VALUES (?, ?, ?, ?, NULL, 'pending', ?, NULL, NULL)`).run(id, gameId, ex.id, note, at);
        out.requestId = id;
      } else if (more && presetSeatList) {
        // Read again: the marks and the note sent with this ask are part of what the council is told.
        const cur = toExploration(db, explorationRow(db, gameId, ex.id));
        const lastKind = cur.rounds.at(-1)?.variants[0]?.kind;
        const kind = more.kind ?? lastKind ?? 'text';
        const roundId = newId('r');
        const refs = keptImageRefs(gameId, cur);
        council = {
          roundId, direction: more.direction, blind: true,
          input: {
            mode: 'attempts',
            brief: { prompt: councilPrompt(db, cur, more.direction, kind), kind, ...(refs.length ? { refs } : {}) },
            seats: presetSeatList, blind: true, origin: `${STUDIO_ORIGIN_PREFIX}${ex.id}`, outDir: roundDir(gameId, ex.id, roundId),
          },
        };
        out.roundId = roundId;
      }
      // The agent hears of every change. A pick's inbox item and a request say the rest, so a notice would repeat them;
      // a council round is served by Poof and asks nothing of the agent.
      if (pickedId || out.requestId) supersedeNotices(db, ex.id, at);
      else if (!more && (park !== undefined || marked.length || note)) {
        queueNotice(db, gameId, ex.id, at, { ...(park === undefined ? {} : { change: park ? 'parked' as const : 'resumed' as const }), variantIds: marked, ...(note ? { note } : {}) });
      }
      // Any change moves `updated_at`: the agent's answers read (`listAnswers`) is keyed on it.
      if (cleanVerdicts.length || override || note || more) db.prepare('UPDATE studio_explorations SET updated_at = ? WHERE id = ?').run(at, ex.id);
      wrote = changes() !== before;
      return { ...out, exploration: toExploration(db, explorationRow(db, gameId, ex.id)) };
    }).immediate();
  });
  if (!res.ok) return res;

  // Said once, after the council run of a `more` is recorded or its direction kept.
  try {
    for (const runId of stop) stopCouncilRun(runId);
    for (const runId of reveal) {
      try { revealCouncilRun(runId); } catch (e) { logger.warn(`[decision-studio] reveal of council run ${runId} failed: ${e instanceof Error ? e.message : String(e)}`); }
    }
    // Assigned inside the transaction closure, which control-flow narrowing cannot see.
    const c = council as CouncilPlan | null;
    if (c) {
      let started: string | null = null;
      try {
        fs.mkdirSync(c.input.outDir, { recursive: true });
        const run = startCouncilRun(c.input, () => { syncRounds(gameId); });
        started = run.id;
        getStudioDb().prepare(`INSERT INTO studio_council_runs (run_id, game_id, exploration_id, round_id, direction, blind, state, note, created_at, settled_at)
          VALUES (?, ?, ?, ?, ?, ?, 'running', NULL, ?, NULL)`).run(run.id, gameId, res.data.exploration.id, c.roundId, c.direction, c.blind ? 1 : 0, at);
        return { ok: true, data: { ...res.data, councilRunId: run.id } };
      } catch (e) {
        const why = e instanceof Error ? e.message : String(e);
        if (started) {
          // The seats are working but nothing would ever land them: end them rather than let them spend unseen.
          stopCouncilRun(started);
          return { ok: false, error: `verdicts and notes were saved, but the council run could not be recorded, so it was stopped: ${why}`, status: 500 };
        }
        // The owner's words must outlive the run that did not start: the agent serves them as a request instead.
        const kept = guard(() => {
          const id = newId('rq');
          getStudioDb().prepare(`INSERT INTO studio_requests (id, game_id, exploration_id, direction, kind, state, created_at, settled_at, note)
            VALUES (?, ?, ?, ?, ?, 'pending', ?, NULL, NULL)`).run(id, gameId, res.data.exploration.id, c.direction, c.input.brief.kind, at);
          return id;
        });
        logger.warn(`[decision-studio] the council run for ${res.data.exploration.id} did not start: ${why}`);
        if (kept.ok) return { ok: true, data: { ...res.data, roundId: undefined, requestId: kept.data, note: `the council run did not start (${why}); your direction went to the agent as a request` } };
        // The runner throws `CouncilInputError` for an input it refuses (the caller's fault), anything else is ours.
        const refused = e instanceof Error && e.name === 'CouncilInputError';
        return { ok: false, error: `verdicts and notes were saved, but the council run did not start: ${why}`, status: refused ? 400 : 500 };
      }
    }
    return res;
  } finally {
    if (wrote) announce(gameId, opts.now);
  }
}

// ── council runs -> rounds ──────────────────────────────────────────────────────────────────────────────────

export interface StudioCouncilRun {
  runId: string;
  explorationId: string;
  roundId: string;
  direction: string;
  state: 'running' | 'landed' | 'failed';
  createdAt: string;
  note?: string;
}

const FINISHED = new Set(['done', 'failed', 'cancelled']);

/** A run output's files relative to the round folder (outputs are relative to the run's outDir = the round folder). */
function outputFiles(dir: string, seatId: string, files: readonly string[] | undefined): string[] {
  return (files ?? []).map((f) => f.replace(/\\/g, '/')).map((f) => (fileInsideDir(dir, f) ? f : fileInsideDir(dir, `${seatId}/${f}`) ? `${seatId}/${f}` : f))
    .filter((f) => fileInsideDir(dir, f));
}

/** The one line an option is called by, and a pick's recorded answer: a seat's Markdown is not part of either. */
function plainLine(text: string): string | undefined {
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^\s*(?:(?:#{1,6}|>|[-*+]|\d{1,2}[.)])\s+)+/, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/\*\*|__|`/g, '').replace(/(^|[\s(])[*_](\S(?:.*?\S)?)[*_](?=$|[\s).,;:!?])/g, '$1$2').trim();
    // A rule or a fence is no answer.
    if (/[\p{L}\p{N}]/u.test(line)) return line;
  }
  return undefined;
}

function landRun(row: CouncilRunRow, run: CouncilRun, now: Date): { state: 'landed' | 'failed'; note?: string } {
  const dir = roundDir(row.game_id, row.exploration_id, row.round_id);
  const seats = new Map(run.seats.map((s) => [s.id, s]));
  const variants: VariantInput[] = [];
  /** An option keeps its seat's letter: the run's card says "Seat A failed, seat B finished" beside it. */
  const labels: string[] = [];
  const errors: string[] = [];
  for (const o of run.outputs) {
    // A stopped seat's kept work (`partial`) lands too, named unfinished: it was paid for and the owner can still judge it.
    const unfinished = o.state === 'failed' && o.partial === true;
    if (o.state !== 'done') errors.push(`${o.label}: ${o.error ?? o.state}`);
    if (o.state !== 'done' && !unfinished) continue;
    const seat = seats.get(o.seatId);
    const files = outputFiles(dir, o.seatId, o.files);
    const text = (o.text ?? '').trim();
    const first = plainLine(text);
    const whole = unfinished ? `Unfinished: ${first ?? 'this seat was stopped before it was done'}` : first ?? `Variant ${o.label}`;
    const summary = whole.length > SUMMARY_MAX ? `${whole.slice(0, SUMMARY_MAX - 1).trimEnd()}…` : whole;
    // One seat's broken work must not take the others' with it: `addRound` refuses the whole round.
    if (o.kind !== 'text' && files.length === 0) { errors.push(`${o.label}: no files on disk`); continue; }
    if (o.kind === 'spike' && !/\.html?$/i.test(files[0])) { errors.push(`${o.label}: no page to open`); continue; }
    labels.push(o.label);
    variants.push({
      kind: o.kind, summary,
      ...(text && text !== summary ? { body: text.slice(0, BODY_MAX) } : {}),
      ...(files.length ? { files } : {}),
      ...(seat ? { source: { seat: seat.label, model: seat.model, ...(seat.effort ? { effort: seat.effort } : {}) } } : {}),
    });
  }
  if (variants.length === 0) return { state: 'failed', note: `the council run ${run.state} with no usable output${errors.length ? `: ${errors.join('; ')}` : ''}` };
  const r = addRound(row.game_id, row.exploration_id, {
    direction: row.direction, by: 'council', blind: row.blind === 1, councilRunId: run.id, variants: variants.slice(0, VARIANTS_MAX),
  }, { now, roundId: row.round_id, labels });
  if (!r.ok) return { state: 'failed', note: r.error };
  return { state: 'landed', ...(errors.length ? { note: `some seats failed: ${errors.join('; ')}` } : {}) };
}

/** Turn every finished Studio-origin council run of a game into its round. Never throws. */
export function syncRounds(gameId: string, now: Date = new Date()): number {
  let landed = 0;
  let settled = 0;
  try {
    const db = getStudioDb();
    const rows = db.prepare(`SELECT * FROM studio_council_runs WHERE game_id = ? AND state = 'running'`).all(gameId) as CouncilRunRow[];
    // Another Poof server on this database may land the same run: whoever comes second changes nothing.
    const settle = db.prepare(`UPDATE studio_council_runs SET state = ?, note = ?, settled_at = ? WHERE run_id = ? AND state = 'running'`);
    const open = db.prepare(`SELECT 1 FROM studio_council_runs WHERE run_id = ? AND state = 'running'`);
    for (const row of rows) {
      let run: CouncilRun | null;
      try { run = readCouncilRun(row.run_id); } catch (e) {
        logger.warn(`[decision-studio] council run ${row.run_id} could not be read: ${e instanceof Error ? e.message : String(e)}`);
        continue;
      }
      if (!run) { settle.run('failed', 'the council run no longer exists', now.toISOString(), row.run_id); settled += 1; continue; }
      if (!FINISHED.has(run.state)) continue;
      try {
        // The round and its settled row are one write, so a run is never landed and then called failed.
        const out = db.transaction(() => {
          if (!open.get(row.run_id)) return null;
          const o = landRun(row, run, now);
          settle.run(o.state, o.note ?? null, now.toISOString(), row.run_id);
          return o;
        }).immediate();
        if (!out) continue;
        settled += 1;
        if (out.state === 'landed') landed += 1;
      } catch (e) {
        // One run that cannot be landed must not hold back the ones after it, nor block its decision for ever.
        const why = e instanceof Error ? e.message : String(e);
        logger.warn(`[decision-studio] council run ${row.run_id} could not be landed: ${why}`);
        // Another writer held the database: nothing is wrong with the run, and the next read lands it.
        if (String((e as { code?: unknown } | null)?.code ?? '').startsWith('SQLITE_BUSY')) continue;
        settle.run('failed', `could not be landed: ${why}`, now.toISOString(), row.run_id);
        settled += 1;
      }
    }
  } catch (e) {
    logger.warn(`[decision-studio] syncRounds(${gameId}) failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  // Only a run that was still open counts, so a list that the page asks for cannot make it ask again.
  if (settled) announce(gameId, now);
  return landed;
}

/**
 * Studio council runs of a game: running ones first, then the most recent settled ones (capped). The note says why a
 * seat failed in its program's words, so it names no model while the round's makers are hidden.
 */
export function listCouncilRuns(gameId: string, limit = 20): StudioCouncilRun[] {
  const rows = getStudioDb().prepare(`SELECT c.*, e.state AS question FROM studio_council_runs c
    LEFT JOIN studio_explorations e ON e.id = c.exploration_id WHERE c.game_id = ?
    ORDER BY (c.state = 'running') DESC, c.created_at DESC LIMIT ?`).all(gameId, limit) as (CouncilRunRow & { question: string | null })[];
  const hidden = (r: (typeof rows)[number]) => r.blind === 1 && !makersRevealed(r.question ?? 'exploring');
  return rows.map((r) => ({
    runId: r.run_id, explorationId: r.exploration_id, roundId: r.round_id, direction: r.direction,
    state: r.state as StudioCouncilRun['state'], createdAt: r.created_at, ...(r.note ? { note: hidden(r) ? hideMakers(r.note) : r.note } : {}),
  }));
}

// ── requests ────────────────────────────────────────────────────────────────────────────────────────────────

const REQUEST_STATES = ['pending', 'done', 'failed'] as const;

function toRequest(r: RequestRow): StudioRequest {
  return {
    id: r.id, gameId: r.game_id, explorationId: r.exploration_id, direction: r.direction,
    ...(r.kind ? { kind: r.kind as StudioRequest['kind'] } : {}),
    state: r.state as StudioRequest['state'], createdAt: r.created_at, ...(r.note ? { note: r.note } : {}),
  };
}

/** A game's requests, oldest first. `state` defaults to `pending`; `all` lists every state. */
export function listRequests(gameId: string, state: StudioRequest['state'] | 'all' = 'pending'): StudioRequest[] {
  if (!isWellFormedGameId(gameId)) return [];
  const db = getStudioDb();
  const rows = (state === 'all'
    ? db.prepare('SELECT * FROM studio_requests WHERE game_id = ? ORDER BY created_at, rowid').all(gameId)
    : db.prepare('SELECT * FROM studio_requests WHERE game_id = ? AND state = ? ORDER BY created_at, rowid').all(gameId, state)) as RequestRow[];
  return rows.map(toRequest);
}

/** A request as the page reads it: the wire shape plus when it was settled (read-side only). */
export type StudioRequestWithSettled = StudioRequest & { settledAt?: string };

/**
 * A game's most recent requests in every state (the newest `limit`, listed oldest first), each with its `settledAt`,
 * so the page can tell "your agent has it" from "your agent replied". Read-only.
 */
export function listRecentRequests(gameId: string, limit = 50): StudioRequestWithSettled[] {
  if (!isWellFormedGameId(gameId)) return [];
  const rows = getStudioDb().prepare('SELECT * FROM studio_requests WHERE game_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?')
    .all(gameId, limit) as RequestRow[];
  return rows.reverse().map((r) => ({ ...toRequest(r), ...(r.settled_at ? { settledAt: r.settled_at } : {}) }));
}

export function isRequestState(v: unknown): v is StudioRequest['state'] {
  return typeof v === 'string' && (REQUEST_STATES as readonly string[]).includes(v);
}

// ── answers (the agent's one place to gather) ───────────────────────────────────────────────────────────────

/** What the owner did on one exploration, as the agent reads it each turn. */
export interface StudioAnswer {
  explorationId: string;
  dimension: string;
  question: string;
  state: ExplorationState;
  updatedAt: string;
  /** The picked variant (an override is the `owner` round's one variant; `override` then carries its words). */
  picked?: { variantId: string; label: string; round: number; summary: string };
  /** Set when several options were kept: all of them, `picked` being the first. */
  kept?: { variantId: string; label: string; round: number; summary: string }[];
  override?: string;
  ownerNote?: string;
  /** The owner's exploration-level notes sent after `since` (all of them without `since`), oldest first. */
  notes: { note: string; with: string; at: string }[];
  /** Every variant the owner judged or annotated (verdict not `none`, or a note). */
  verdicts: { variantId: string; label: string; round: number; verdict: VariantVerdict; note?: string }[];
  /** "More" asks still waiting for the chat agent. */
  pendingRequests: { id: string; direction: string; createdAt: string; kind?: StudioRequest['kind'] }[];
}

export interface StudioAnswers {
  gameId: string;
  since?: string;
  /** Pass as the next `since`: the newest `updatedAt` returned (or the given `since` when nothing changed). */
  next?: string;
  answers: StudioAnswer[];
}

/** The explorations of a game changed after `since` (ISO time; omitted = all), oldest change first. */
export function listAnswers(gameId: string, since?: string): StudioResult<StudioAnswers> {
  return guard(() => {
    gameOf(gameId);
    let sinceIso: string | undefined;
    if (since !== undefined && since !== '') {
      const t = Date.parse(since);
      if (Number.isNaN(t)) refuse(`since must be an ISO time (e.g. "2026-12-18T10:00:00Z"); got ${JSON.stringify(since)}`);
      sinceIso = new Date(t).toISOString();
    }
    const db = getStudioDb();
    const rows = (sinceIso
      ? db.prepare('SELECT * FROM studio_explorations WHERE game_id = ? AND updated_at > ? ORDER BY updated_at, rowid').all(gameId, sinceIso)
      : db.prepare('SELECT * FROM studio_explorations WHERE game_id = ? ORDER BY updated_at, rowid').all(gameId)) as ExplorationRow[];
    const notesOf = db.prepare('SELECT * FROM studio_notes WHERE exploration_id = ? AND created_at > ? ORDER BY created_at, rowid');
    const requestsOf = db.prepare(`SELECT * FROM studio_requests WHERE exploration_id = ? AND state = 'pending' ORDER BY created_at, rowid`);
    const answers = rows.map((row): StudioAnswer => {
      const ex = toExploration(db, row);
      let picked: StudioAnswer['picked'];
      let override: string | undefined;
      const verdicts: StudioAnswer['verdicts'] = [];
      const kept: NonNullable<StudioAnswer['kept']> = [];
      for (const r of ex.rounds) {
        for (const v of r.variants) {
          if (v.id === ex.pickedVariantId) {
            picked = { variantId: v.id, label: v.label, round: r.n, summary: v.summary };
            if (r.by === 'owner' && !ex.pickedVariantIds) override = v.body ?? v.summary;
          }
          if (ex.pickedVariantIds?.includes(v.id)) kept.push({ variantId: v.id, label: v.label, round: r.n, summary: v.summary });
          if (v.verdict !== 'none' || v.note) {
            verdicts.push({ variantId: v.id, label: v.label, round: r.n, verdict: v.verdict, ...(v.note ? { note: v.note } : {}) });
          }
        }
      }
      return {
        explorationId: ex.id, dimension: ex.dimension, question: ex.question, state: ex.state, updatedAt: ex.updatedAt,
        ...(picked ? { picked } : {}), ...(kept.length ? { kept } : {}), ...(override ? { override } : {}), ...(ex.ownerNote ? { ownerNote: ex.ownerNote } : {}),
        notes: (notesOf.all(ex.id, sinceIso ?? '') as NoteRow[]).map((n) => ({ note: n.note, with: n.with_kind, at: n.created_at })),
        verdicts,
        pendingRequests: (requestsOf.all(ex.id) as RequestRow[]).map((q) => ({ id: q.id, direction: q.direction, createdAt: q.created_at, ...(q.kind ? { kind: q.kind as StudioRequest['kind'] } : {}) })),
      };
    });
    const next = answers.at(-1)?.updatedAt ?? sinceIso;
    return { gameId, ...(sinceIso ? { since: sinceIso } : {}), ...(next ? { next } : {}), answers };
  }, 'the answers could not be read');
}

/** Settle a pending request `done` or `failed` (with an optional note). A settled one answers 409. */
export function settleRequest(
  gameId: string, input: { id: string; state: 'done' | 'failed'; note?: string }, opts: { now?: Date } = {},
): StudioResult<StudioRequest> {
  const res = guard(() => {
    gameOf(gameId);
    if (!input || typeof input.id !== 'string' || !input.id) refuse('id is required');
    if (input.state !== 'done' && input.state !== 'failed') refuse('state must be done or failed');
    const note = str(input.note, 'note', NOTE_MAX);
    const db = getStudioDb();
    const row = db.prepare('SELECT * FROM studio_requests WHERE id = ? AND game_id = ?').get(input.id, gameId) as RequestRow | undefined;
    if (!row) refuse(`no request ${input.id} for ${gameId}`, 404);
    if (row.state !== 'pending') refuse(`request ${input.id} is already ${row.state}`, 409);
    const at = (opts.now ?? new Date()).toISOString();
    db.prepare('UPDATE studio_requests SET state = ?, note = ?, settled_at = ? WHERE id = ?').run(input.state, note ?? null, at, input.id);
    return toRequest(db.prepare('SELECT * FROM studio_requests WHERE id = ?').get(input.id) as RequestRow);
  });
  if (res.ok) announce(gameId, opts.now);
  return res;
}
