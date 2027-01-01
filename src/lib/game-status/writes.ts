/**
 * Server-only: every write to a game's project status. Each operation is validated first, runs in ONE SQLite
 * transaction, appends at least one `gs_history` line in that same transaction, and publishes `status.changed`
 * only after it commits. A refused or failed write returns `{ ok: false, error }` and changes nothing.
 *
 * Two writers, two doors:
 *  - the agent (`POST .../status/write`, `requireOperator`): `writeDecision`, `openProblem`, `fixProblem`,
 *    `addEvidence`, `importAssets`, `setMeta`, `setView`, `ackInbox` (the game's records: `./records.ts`);
 *  - the owner's click (`POST .../status/actions`, the browser gate): `recordOwnerAction` - the decision change,
 *    its history line and the inbox item the agent reads next all commit together.
 * `expireInbox` is a write too (pending -> expired); the snapshot runs it before it reads.
 *
 * A dimension id must be in `DEFAULT_DIMENSIONS`; anything else is refused before the transaction opens. An id the
 * eight-area change renamed (`DIMENSION_RENAMES`, `knowhow.tests`) means its new id; a retired one
 * (`RETIRED_DIMENSIONS`, `knowhow.framework`) is refused with the reason it left.
 */
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  DEFAULT_DIMENSIONS, DECIDED_BY_AGENT, DECIDED_BY_OWNER, DecidedBySchema, IsoTime, MilestoneSchema, ProblemActionSchema,
  ProblemSeveritySchema, RETIRED_DIMENSIONS, StatusViewSchema, currentDimensionId, runParse,
  type DecisionState, type HistoryKind, type InboxKind, type Milestone, type ProblemAction, type ViewBlock,
} from '@pof-std/contracts';
import { z } from 'zod';
import { logger } from '@/lib/logger';
import { builtInGame } from '@/lib/games/registry';
import { closeGameId } from './gameRefusal';
import { isWellFormedGameId } from '@/lib/games/types';
import { publishStatusChanged } from './events';
import { fileReader, latestChecks, NO_ANSWER, readsAs, standingAnswer, unprovenReasons, wireDimension, type ProofRead } from './proof';
import { assetPath, stampAssets, stampRef, type AssetStamp, type Stamp } from './stamps';
import { thoughtNotRead, thoughtNotWorked } from '@/lib/dispatch/thoughtUnread';
import { placesOf, type FileHome, type PlacesDeps } from '@/lib/floor/read/places';
import { AssetMediaSchema, withoutMeasured } from './assetMedia';
import { storedJson } from './damaged';
import {
  ensureStatusTables, getStatusDb, type AssetRow, type DecisionRow, type EvidenceRow, type InboxRow, type ProblemRow,
} from './statusDb';

export interface WriteOpts {
  /** Default `getStatusDb()`. */
  db?: Database.Database;
  /** Default `new Date()`. Every timestamp of one write is this instant. */
  now?: Date;
  /** Tests: the folders a named file is looked for in. Default: the game's own and Poof's area for it. */
  places?: PlacesDeps;
}

/** A pending inbox item the agent has not settled expires after this. */
export const INBOX_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const TEXT_MAX = 4000;
export const SUPERSEDED_NOTE = 'superseded';

const DIMENSION_LABEL = new Map(DEFAULT_DIMENSIONS.dimensions.map((d) => [d.id, d.label]));

export function isKnownDimension(id: unknown): id is string {
  return typeof id === 'string' && DIMENSION_LABEL.has(id);
}

/* ------------------------------------------------------------ plumbing */

/** HTTP-shaped refusal codes: 400 malformed, 404 no such thing, 409 conflicts with the stored state, 500 the store failed. */
export type WriteStatus = 400 | 404 | 409 | 500;

/** `Result<T, string>`-compatible, plus the status a route answers with. */
export type WriteResult<T> = { ok: true; data: T } | { ok: false; error: string; status: WriteStatus };

/** Thrown inside a transaction to roll it back with an owner-readable reason. */
class Refusal extends Error {
  constructor(message: string, readonly status: WriteStatus) { super(message); }
}

export function refuse(msg: string, status: WriteStatus = 400): never { throw new Refusal(msg, status); }

function text(v: unknown, field: string, required: true): string;
function text(v: unknown, field: string, required?: false): string | undefined;
function text(v: unknown, field: string, required = false): string | undefined {
  if (v === undefined || v === null || v === '') return required ? refuse(`${field} is required`) : undefined;
  if (typeof v !== 'string') return refuse(`${field} must be a string`);
  const t = v.trim();
  if (!t) return required ? refuse(`${field} is required`) : undefined;
  if (t.length > TEXT_MAX) return refuse(`${field} is longer than ${TEXT_MAX} characters`);
  return t;
}

export function byOf(v: unknown): string {
  if (v === undefined) return DECIDED_BY_AGENT;
  const r = DecidedBySchema.safeParse(typeof v === 'string' ? v.trim() : v);
  return r.success ? r.data : refuse('by must be "you", a person\'s name or "Claude Code" (1..80 characters)');
}

/** Why a retired decision left the status (the refusal a write naming it gets). */
export function retiredReason(id: string): string {
  return `${id} left the status on 2026-12-17: the framework pack and rules are the agent's settings now`
    + ` (write problems and evidence about it on ${RETIRED_DIMENSIONS[id]})`;
}

/** The current id a write means: itself, or its rename. A retired or unknown id is refused. */
function dimensionOf(v: unknown): string {
  if (typeof v === 'string' && v in RETIRED_DIMENSIONS) refuse(retiredReason(v));
  const id = typeof v === 'string' ? currentDimensionId(v) : undefined;
  return id && isKnownDimension(id) ? id : refuse(unknownDimension(v));
}

/** Why a decision id is refused: the one probably meant, and the call that lists them all. */
export function unknownDimension(v: unknown): string {
  const ids = [...DIMENSION_LABEL.keys()];
  const key = typeof v === 'string' ? v.slice(v.lastIndexOf('.') + 1).toLowerCase() : '';
  const sameKey = ids.filter((id) => id.slice(id.indexOf('.') + 1).toLowerCase() === key);
  const close = sameKey.length === 1 ? sameKey[0] : typeof v === 'string' ? closeGameId(v, ids) : undefined;
  return `unknown dimension ${JSON.stringify(v)}.${close ? ` Did you mean "${close}"?` : ''} poof_status_get { gameId } lists every decision id in \`decisions\``;
}

const labelOf = (dim: string) => DIMENSION_LABEL.get(dim) ?? dim;

export interface Change<T> { value: T; changed: boolean }

/**
 * Validate the game id, then run `body` in one transaction. A `Refusal` (or any throw) rolls everything back.
 * `status.changed` is published after the commit, and only when the body changed something. Inside another transaction
 * nothing is committed yet: the outer write announces.
 */
export function run<T>(gameId: string, opts: WriteOpts, body: (db: Database.Database, at: string) => Change<T>): WriteResult<T> {
  if (!isWellFormedGameId(gameId)) return { ok: false, error: `"${gameId}" is not a game id`, status: 400 };
  const db = opts.db ?? getStatusDb();
  if (opts.db) ensureStatusTables(db);
  const at = (opts.now ?? new Date()).toISOString();
  let out: Change<T>;
  try {
    out = db.transaction(() => body(db, at)).immediate();
  } catch (e) {
    if (e instanceof Refusal) return { ok: false, error: e.message, status: e.status };
    logger.error(`[status] a write for ${gameId} failed, nothing was changed:`, e);
    return { ok: false, error: `status write failed, nothing was changed: ${e instanceof Error ? e.message : String(e)}`, status: 500 };
  }
  if (out.changed && !db.inTransaction) publishStatusChanged(gameId, at);
  return { ok: true, data: out.value };
}

export function touchMeta(db: Database.Database, gameId: string, at: string): boolean {
  const existed = db.prepare('SELECT 1 FROM gs_meta WHERE game_id = ?').get(gameId) !== undefined;
  db.prepare(`INSERT INTO gs_meta (game_id, onboarded_at, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(game_id) DO UPDATE SET updated_at = excluded.updated_at`).run(gameId, at, at);
  return !existed;
}

export interface HistoryLine { who: string; kind: HistoryKind; dimension?: string; from?: string | null; to?: string | null; what: string }

export function appendHistory(db: Database.Database, gameId: string, at: string, h: HistoryLine): number {
  const r = db.prepare(`INSERT INTO gs_history (game_id, at, who, kind, dimension, from_val, to_val, what)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(gameId, at, h.who, h.kind, h.dimension ?? null, h.from || null, h.to || null, h.what);
  return Number(r.lastInsertRowid);
}

function readDecision(db: Database.Database, gameId: string, dimension: string): DecisionRow {
  const row = db.prepare('SELECT * FROM gs_decisions WHERE game_id = ? AND dimension = ?').get(gameId, dimension) as DecisionRow | undefined;
  return row ?? {
    game_id: gameId, dimension, state: 'open', answer: null, proposal: null, reason: null,
    source: null, decided_by: null, decided_at: null, updated_at: '',
  };
}

/** A problem's stored choices. Text that does not read is no choices, not an error: one row must not take the page down. */
export function storedAction(text: string | null): ProblemAction | undefined {
  if (!text) return undefined;
  try { return ProblemActionSchema.safeParse(JSON.parse(text)).data; } catch { return undefined; }
}

/**
 * The state an asked decision goes back to when another one is asked. A blocked one is blocked again: a question does not
 * lift a block. Else, with a draft it is `proposed`, and without one what it was before the ask: asking again about a
 * settled answer must not reopen it.
 */
function stateBeforeAsk(db: Database.Database, d: DecisionRow): DecisionRow['state'] {
  const row = db.prepare(`SELECT from_val FROM gs_history WHERE game_id = ? AND dimension = ? AND kind = 'decision-asked' AND from_val <> 'asked' ORDER BY id DESC LIMIT 1`)
    .get(d.game_id, d.dimension) as { from_val: string } | undefined;
  const was = row?.from_val;
  if (was === 'blocked') return 'blocked';
  if (d.proposal) return 'proposed';
  if (d.answer) return was === 'evidenced' ? 'evidenced' : 'confirmed';
  return was === 'na' ? 'na' : 'open';
}

/** What a decision is while nobody asks about it. */
const beneath = (db: Database.Database, d: DecisionRow): string => (d.state === 'asked' ? stateBeforeAsk(db, d) : d.state);

/**
 * The stored reason, when it still holds for `words`. A reason is why ONE wording was drafted or chosen (the draft's
 * while there is one), so it goes when the words do: the agent's case for its own draft is not why the owner answered
 * something else. Why a decision was not needed, or what it waited for, ends with that state, also when it was asked meanwhile.
 */
function keptReason(db: Database.Database, cur: DecisionRow, words: string): string | null {
  const state = beneath(db, cur);
  return state !== 'na' && state !== 'blocked' && words === (cur.proposal ?? cur.answer) ? cur.reason : null;
}

function saveDecision(db: Database.Database, row: DecisionRow, at: string): void {
  db.prepare(`INSERT INTO gs_decisions (game_id, dimension, state, answer, proposal, reason, source, decided_by, decided_at, updated_at)
    VALUES (@game_id, @dimension, @state, @answer, @proposal, @reason, @source, @decided_by, @decided_at, @updated_at)
    ON CONFLICT(game_id, dimension) DO UPDATE SET state = excluded.state, answer = excluded.answer, proposal = excluded.proposal,
      reason = excluded.reason, source = excluded.source, decided_by = excluded.decided_by, decided_at = excluded.decided_at,
      updated_at = excluded.updated_at`).run({ ...row, updated_at: at });
}

/** `on`: the decision as it is now. The answer that stands is kept, so a later one never takes this result for its own. */
function insertEvidence(db: Database.Database, gameId: string, on: DecisionRow, ev: EvidenceInput, at: string, stamp: Stamp | undefined): void {
  db.prepare(`INSERT INTO gs_evidence (game_id, dimension, name, run_ref, checked, passed, at, answer, file_path, file_home, file_size, file_mtime, file_hash, file_commit)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(gameId, on.dimension, ev.name, ev.runRef ?? null, ev.checked ?? null, ev.passed ? 1 : 0, at, standingAnswer(on) ?? NO_ANSWER,
    stamp?.path ?? null, stamp?.home ?? null, stamp?.size ?? null, stamp?.mtime ?? null, stamp?.hash ?? null, stamp?.commit ?? null);
}

const hasStatus = (db: Database.Database, gameId: string) => db.prepare('SELECT 1 FROM gs_meta WHERE game_id = ?').get(gameId) !== undefined;

/* ------------------------------------------------------------ decisions (the agent) */

export const DECISION_ACTIONS = ['ask', 'propose', 'confirm', 'change', 'lock', 'na', 'evidence', 'block', 'reopen'] as const;
export type DecisionAction = (typeof DECISION_ACTIONS)[number];

export interface EvidenceInput { name: string; runRef?: string; checked?: string; passed: boolean }

export interface DecisionWrite {
  dimension: string;
  action: DecisionAction;
  /** The answer (`confirm`, `change`, `lock`). */
  value?: string;
  /** The agent's draft (`propose`, optionally `ask`). */
  proposal?: string;
  /** Why (`na` and `block` require it). */
  reason?: string;
  /** Where the decision came from (`chat`, `design-doc`, `onboarding`, …). Kept when omitted. */
  source?: string;
  /** `decidedBy`: `you`, a person's name, or `Claude Code` (the default). */
  by?: string;
  /** The `evidence` action's proof. */
  evidence?: EvidenceInput;
}

const SETTLED: readonly string[] = ['confirmed', 'locked', 'evidenced'];

const NESTED = 'writeDecision takes the check inside evidence: { op: "writeDecision", dimension, action: "evidence", evidence: { name, passed, runRef? } }';
const FLAT = 'addEvidence takes the check\'s fields beside dimension, not inside evidence: { op: "addEvidence", dimension, name, passed, runRef? }';

/**
 * An answer or a move of the owner that the agent has not settled may be one it has not read: the click lands at once,
 * also in the middle of the agent's turn. Until it is settled the agent only records checks: a draft, a question or a
 * block would leave the answer stored, but the decision would no longer read as decided.
 */
function refuseOverClick(db: Database.Database, gameId: string, dimension: string, at: string): void {
  const click = db.prepare(`SELECT id, payload_json FROM gs_inbox WHERE game_id = ? AND dimension = ? AND problem_id IS NULL AND state = 'pending'
    AND kind IN ('answer', 'move') AND expires_at > ? ORDER BY created_at DESC LIMIT 1`).get(gameId, dimension, at) as Pick<InboxRow, 'id' | 'payload_json'> | undefined;
  if (!click) return;
  const json = storedJson(click.payload_json), did = json.ok ? (json.value as { applied?: unknown } | undefined)?.applied : undefined;
  refuse(`the owner decided ${dimension} on the Floor Plan and that click is not settled yet${typeof did === 'string' ? ` ("${did.length > 160 ? `${did.slice(0, 160)}…` : did}")` : ''}, so nothing was written.`
    + ` Read it with poof_inbox { gameId: "${gameId}" }, settle it with poof_inbox_ack { gameId: "${gameId}", id: "${click.id}", state: "applied", note }, then write only what still holds beside it`, 409);
}

/** `at` is where the fields were looked for: `evidence.` (writeDecision) or nothing (addEvidence). */
export function evidenceOf(v: unknown, at: 'evidence.' | ''): EvidenceInput {
  if (!v || typeof v !== 'object') return refuse(NESTED);
  const e = v as Record<string, unknown>;
  if (at === '' && e.passed === undefined && e.evidence) refuse(FLAT);
  if (typeof e.passed !== 'boolean') return refuse(`${at}passed must be true or false`);
  return { name: text(e.name, `${at}name`, true), runRef: text(e.runRef, `${at}runRef`), checked: text(e.checked, `${at}checked`), passed: e.passed };
}

/** A decision's checks read as the snapshot reads them: stored ids through `wireDimension`, oldest first. */
function evidenceOn(db: Database.Database, gameId: string, dimension: string): (EvidenceRow & { rid: number })[] {
  const rows = db.prepare('SELECT rowid AS rid, * FROM gs_evidence WHERE game_id = ? ORDER BY at, rowid').all(gameId) as (EvidenceRow & { rid: number })[];
  return rows.filter((e) => wireDimension(e.dimension) === dimension);
}

/** Why the decision's checks do not prove its answer, as they stand now (`./proof`). */
function whyUnproven(db: Database.Database, gameId: string, on: DecisionRow, file: ProofRead): string[] {
  return unprovenReasons(latestChecks(evidenceOn(db, gameId, on.dimension), wireDimension).get(on.dimension) ?? [], true, file, standingAnswer(on));
}

/** The open problems on a decision, stored ids through `wireDimension` as the snapshot reads them. */
function openOn(db: Database.Database, gameId: string, dimension: string): ProblemRow[] {
  return (db.prepare(`SELECT * FROM gs_problems WHERE game_id = ? AND status = 'open' ORDER BY opened_at, id`).all(gameId) as ProblemRow[])
    .filter((p) => wireDimension(p.dimension) === dimension);
}

/** An open problem withdraws the proof whatever the checks say. */
const stillOpen = (problems: readonly ProblemRow[]) => problems.map((p) => `The problem "${p.title}" (${p.id}) is still open.`);

/** What `runRef` has to name for a pass to be proof (`./proof`). */
export const CHECK_FILE_WORDS = 'runRef names a check file (pof.evidence/1, in the game\'s folder or Poof\'s) that passed, says in counts what it counted and names the commit the game is at';

/** What a write tells the agent when its passing check does not make the decision proven. */
const notProvenYet = (why: readonly string[]) => `Recorded, but not proven yet. ${why.join(' ')}`
  + ` A pass is proof when ${CHECK_FILE_WORDS}, every check of the decision passes and no problem on it is open.`;

export interface DecisionResult {
  dimension: string;
  /** After `evidence` as the owner reads it: a pass that does not prove the decision answers `confirmed`, or `blocked`. */
  state: DecisionState;
  historyId: number;
  /** After the `evidence` action: why the decision does not read as proven, to be fixed in the same turn. */
  notProven?: string;
}

export function writeDecision(gameId: string, input: DecisionWrite, opts: WriteOpts = {}): WriteResult<DecisionResult> {
  // The named file is read and hashed before the transaction opens.
  const stamp = input?.action === 'evidence' ? stampRef(gameId, input.evidence?.runRef, opts.places) : undefined;
  return run(gameId, opts, (db, at) => {
    const dimension = dimensionOf(input?.dimension);
    const op = (DECISION_ACTIONS as readonly string[]).includes(input.action) ? input.action : refuse(`action must be one of: ${DECISION_ACTIONS.join(', ')}`);
    const who = byOf(input.by);
    const value = text(input.value, 'value');
    const proposal = text(input.proposal, 'proposal');
    const reason = text(input.reason, 'reason');
    const source = text(input.source, 'source');
    touchMeta(db, gameId, at);
    const cur = readDecision(db, gameId, dimension);
    if (cur.state === 'locked' && op !== 'evidence') {
      refuse(`${dimension} is locked by the owner; an agent may not change it (the owner can move it on the Floor Plan)`, 409);
    }
    if (op !== 'evidence') refuseOverClick(db, gameId, dimension, at);
    const next: DecisionRow = { ...cur, source: source ?? cur.source };
    const label = labelOf(dimension);
    const extra: HistoryLine[] = [];
    let line: HistoryLine;
    let why: string[] = [];
    let reads: DecisionState | undefined;
    switch (op) {
      case 'ask': {
        // One decision is "asked now": asking another returns the previous one to its queue.
        const prev = db.prepare(`SELECT * FROM gs_decisions WHERE game_id = ? AND state = 'asked' AND dimension <> ?`).all(gameId, dimension) as DecisionRow[];
        for (const p of prev) {
          const back = stateBeforeAsk(db, p);
          saveDecision(db, { ...p, state: back }, at);
          extra.push({ who, kind: 'decision-reopened', dimension: p.dimension, from: 'asked', to: back, what: `No longer asked: ${labelOf(p.dimension)}` });
        }
        // A new draft on a blocked decision ends the block, as `propose` does, so the history says it was drafted first.
        const drafted = proposal !== undefined && beneath(db, cur) === 'blocked';
        if (drafted) extra.push({ who, kind: 'decision-proposed', dimension, to: proposal, what: `Proposed: ${label}` });
        // Asking again without a new draft changes nothing about why.
        Object.assign(next, { state: 'asked', proposal: proposal ?? cur.proposal, reason: reason ?? (proposal === undefined ? cur.reason : keptReason(db, cur, proposal)) });
        line = { who, kind: 'decision-asked', dimension, from: drafted ? 'proposed' : cur.state, to: 'asked', what: `Asked: ${label}` };
        break;
      }
      case 'propose': {
        const p = proposal ?? value ?? refuse('proposal is required');
        Object.assign(next, { state: 'proposed', proposal: p, reason: reason ?? keptReason(db, cur, p) });
        line = { who, kind: 'decision-proposed', dimension, to: p, what: `Proposed: ${label}` };
        break;
      }
      case 'confirm': {
        const a = value ?? cur.proposal ?? refuse('value is required (there is no proposal to confirm)');
        Object.assign(next, { state: 'confirmed', answer: a, proposal: null, reason: reason ?? keptReason(db, cur, a), decided_by: who, decided_at: at });
        line = { who, kind: 'decision-confirmed', dimension, from: cur.answer, to: a, what: `Confirmed: ${label}` };
        break;
      }
      case 'change': {
        const a = value ?? refuse('value is required');
        // A changed answer is no longer the one the evidence proved.
        Object.assign(next, { state: 'confirmed', answer: a, proposal: null, reason: reason ?? keptReason(db, cur, a), decided_by: who, decided_at: at });
        line = { who, kind: 'decision-changed', dimension, from: cur.answer, to: a, what: `Changed decision: ${label}` };
        break;
      }
      case 'lock': {
        const a = value ?? cur.answer ?? cur.proposal ?? refuse('value is required (nothing to lock)');
        Object.assign(next, { state: 'locked', answer: a, proposal: null, reason: reason ?? keptReason(db, cur, a), decided_by: who, decided_at: at });
        line = { who, kind: 'decision-locked', dimension, from: cur.answer, to: a, what: `Locked: ${label}` };
        break;
      }
      case 'na': {
        const r = reason ?? refuse('reason is required to mark a decision not needed');
        Object.assign(next, { state: 'na', answer: null, proposal: null, reason: r, decided_by: who, decided_at: at });
        line = { who, kind: 'decision-na', dimension, from: cur.state, to: 'na', what: `Not needed: ${label}` };
        break;
      }
      case 'evidence': {
        const ev = evidenceOf(input.evidence, 'evidence.');
        if (!SETTLED.includes(cur.state)) refuse(`${dimension} is ${cur.state}; only a settled decision (confirmed, locked or proven) can be proven`, 409);
        insertEvidence(db, gameId, cur, ev, at, stamp);
        // A lock is the owner's and outranks proof: a locked decision stays locked and keeps its evidence.
        next.state = cur.state === 'locked' ? 'locked' : ev.passed ? 'evidenced' : 'confirmed';
        const checks = whyUnproven(db, gameId, cur, fileReader(gameId, opts.places));
        const problems = openOn(db, gameId, dimension);
        why = [...checks, ...stillOpen(problems)];
        reads = readsAs(next.state as DecisionState, problems, checks);
        line = !ev.passed
          ? { who, kind: 'evidence-added', dimension, from: cur.state, to: reads, what: `Evidence failed: ${label} (${ev.name})` }
          : why.length
            ? { who, kind: 'evidence-added', dimension, from: cur.state, to: reads, what: `Passed, not proven yet: ${label} (${ev.name})` }
            : { who, kind: 'proven', dimension, from: cur.state, to: reads, what: `Proved: ${label} (${ev.name})` };
        break;
      }
      case 'block': {
        const r = reason ?? refuse('reason is required to block a decision (name what it waits for)');
        Object.assign(next, { state: 'blocked', reason: r });
        line = { who, kind: 'decision-blocked', dimension, from: cur.state, to: 'blocked', what: `Blocked: ${label}` };
        break;
      }
      case 'reopen': {
        Object.assign(next, { state: 'open', answer: null, proposal: null, reason: reason ?? null, decided_by: null, decided_at: null });
        line = { who, kind: 'decision-reopened', dimension, from: cur.state, to: 'open', what: `Reopened: ${label}` };
        break;
      }
    }
    saveDecision(db, next, at);
    for (const h of extra) appendHistory(db, gameId, at, h);
    const historyId = appendHistory(db, gameId, at, line);
    const state = reads ?? (next.state as DecisionState);
    return { value: { dimension, state, historyId, ...(why.length ? { notProven: notProvenYet(why) } : {}) }, changed: true };
  });
}

/* ------------------------------------------------------------ problems, evidence, assets, meta (the agent) */

export interface ProblemInput {
  /** Default a generated `p-<8 hex>`. */
  id?: string;
  kind: string;
  dimension: string;
  severity: 'blocked' | 'attention';
  title: string;
  detail?: string;
  cause?: string;
  owner?: string;
  action?: ProblemAction;
  by?: string;
}

const PROBLEM_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
/**
 * An asset id is usually the asset's repo-relative path (provenance logs and manifests key by file), so it may hold
 * "/" - but never "..", a leading "/" or a backslash, and it stays bounded.
 */
const ASSET_ID = /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9._\-/ ]{0,255}$/;
const KIND = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function openProblem(gameId: string, input: ProblemInput, opts: WriteOpts = {}): WriteResult<{ id: string; historyId: number }> {
  return run(gameId, opts, (db, at) => {
    const dimension = dimensionOf(input?.dimension);
    const id = input.id === undefined ? `p-${randomUUID().slice(0, 8)}` : (typeof input.id === 'string' && PROBLEM_ID.test(input.id) ? input.id : refuse('id must be 1..64 letters, digits, ".", "_" or "-"'));
    const kind = typeof input.kind === 'string' && KIND.test(input.kind) ? input.kind : refuse('kind must be a lowercase slug (fps, buildfail, unlicensed, …)');
    const sev = ProblemSeveritySchema.safeParse(input.severity);
    if (!sev.success) refuse('severity must be blocked or attention');
    const title = text(input.title, 'title', true);
    let action: ProblemAction | undefined;
    if (input.action !== undefined) {
      const a = ProblemActionSchema.safeParse(input.action);
      action = a.success ? a.data : refuse(`action is malformed: ${a.error?.issues.map((i) => `${i.path.join('.') || 'action'} ${i.message}`).join('; ')}`);
    }
    const who = byOf(input.by);
    touchMeta(db, gameId, at);
    const existing = db.prepare('SELECT status FROM gs_problems WHERE game_id = ? AND id = ?').get(gameId, id) as { status: string } | undefined;
    if (existing) refuse(`problem ${id} already exists (${existing.status}); open a new problem with a new id`, 409);
    db.prepare(`INSERT INTO gs_problems (game_id, id, kind, dimension, severity, title, detail, cause, owner, action_json, opened_at, status, fixed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', NULL)`).run(
      gameId, id, kind, dimension, input.severity, title, text(input.detail, 'detail') ?? null, text(input.cause, 'cause') ?? null,
      text(input.owner, 'owner') ?? null, action ? JSON.stringify(action) : null, at,
    );
    const historyId = appendHistory(db, gameId, at, { who, kind: 'problem-opened', dimension, what: `Problem found: ${title}` });
    return { value: { id, historyId }, changed: true };
  });
}

export function fixProblem(gameId: string, input: { id: string; by?: string; note?: string }, opts: WriteOpts = {}): WriteResult<{ id: string; historyId: number }> {
  return run(gameId, opts, (db, at) => {
    const who = byOf(input?.by);
    const note = text(input?.note, 'note');
    const row = db.prepare('SELECT * FROM gs_problems WHERE game_id = ? AND id = ?').get(gameId, input?.id) as ProblemRow | undefined;
    if (!row) refuse(`no problem ${JSON.stringify(input?.id)} for ${gameId}`, 404);
    if (row.status !== 'open') refuse(`problem ${row.id} is already fixed (${row.fixed_at})`, 409);
    db.prepare(`UPDATE gs_problems SET status = 'fixed', fixed_at = ? WHERE game_id = ? AND id = ?`).run(at, gameId, row.id);
    touchMeta(db, gameId, at);
    const historyId = appendHistory(db, gameId, at, { who, kind: 'problem-fixed', dimension: row.dimension, what: `Fixed: ${row.title}${note ? ` (${note})` : ''}` });
    return { value: { id: row.id, historyId }, changed: true };
  });
}

/** Record a check's result against a decision without moving its state (`writeDecision` action `evidence` moves it). */
export function addEvidence(gameId: string, input: { dimension: string; name: string; runRef?: string; checked?: string; passed: boolean; by?: string }, opts: WriteOpts = {}): WriteResult<{ historyId: number; notProven?: string }> {
  const stamp = stampRef(gameId, input?.runRef, opts.places);
  return run(gameId, opts, (db, at) => {
    if (input?.dimension === undefined) refuse('addEvidence takes exactly one of dimension and quest');
    const dimension = dimensionOf(input.dimension);
    const ev = evidenceOf(input, '');
    const who = byOf(input.by);
    touchMeta(db, gameId, at);
    const on = readDecision(db, gameId, dimension);
    insertEvidence(db, gameId, on, ev, at, stamp);
    const historyId = appendHistory(db, gameId, at, {
      who, kind: 'evidence-added', dimension, what: `Evidence ${ev.passed ? 'passed' : 'failed'}: ${ev.name}${ev.runRef ? ` ${ev.runRef}` : ''}`,
    });
    const why = ev.passed ? [...whyUnproven(db, gameId, on, fileReader(gameId, opts.places)), ...stillOpen(openOn(db, gameId, dimension))] : [];
    return { value: { historyId, ...(why.length ? { notProven: notProvenYet(why) } : {}) }, changed: true };
  });
}

/** A field left out stays as it is stored; `null` or an empty text clears it. */
export interface AssetInput {
  id: string; name: string; category?: string | null; stage?: string | null; licence?: string | null; source?: string | null;
  tool?: string | null; model?: string | null; path?: string | null;
  /** A media file's facts (`AssetMediaSchema`, `./assetMedia.ts`); none = not a registered media file. */
  media?: unknown;
  /** Whose the file is: `game` (in the game's folder) or `poof` (kept to help make it). Left out = where the file is. */
  home?: FileHome;
}
export interface ImportResult {
  added: number; updated: number; unchanged: number;
  /** The files by whose they are: in the game's folder, in Poof's own, or in neither. */
  homes: { game: number; poof: number; notFound: number };
  /** The first 20 that are in neither folder. */
  notFound?: string[];
}
export interface ImportOpts extends WriteOpts { by?: string; /** Tests: the folders to look in. */ places?: PlacesDeps }
const ASSET_FIELDS = ['category', 'stage', 'licence', 'source', 'tool', 'model', 'path'] as const;
export const IMPORT_ASSETS_MAX = 5000;

function mediaJson(v: unknown, field: string): string | null {
  if (v === null) return null;
  const r = runParse(AssetMediaSchema, v);
  return r.ok ? JSON.stringify(r.value) : refuse(issuesText(field, r.issues));
}

/** Whose an asset is: where its file lies. A claim the folders contradict is refused, never stored. */
function homeFor(at: FileHome | undefined, claimed: unknown, field: string, rel: string, places: PlacesDeps): FileHome | undefined {
  if (claimed !== undefined && claimed !== 'game' && claimed !== 'poof') refuse(`${field}.home must be "game" or "poof"`);
  if (claimed === undefined || at === undefined || at === claimed) return at ?? claimed;
  return refuse(claimed === 'poof'
    ? `${field}: "${rel}" is in the game's folder, so it is the game's own. Leave home out, or give Poof's copy another path under ${places.pofDir ?? '~/.pof/games/<id>'}`
    : `${field}: "${rel}" is in Poof's folder, not in the game's. An asset the game uses lives in the game's own folder`);
}

/**
 * The stored media facts of an asset whose import names none. When the file has another content than it had, what was
 * measured of the old one goes. Facts that can not be read stay as they are, so the page keeps saying so.
 */
function keptMedia(text: string | null, otherContent: boolean): string | null {
  if (!text || !otherContent) return text;
  const json = storedJson(text), r = json.ok ? AssetMediaSchema.safeParse(json.value) : undefined;
  return r?.success ? JSON.stringify(withoutMeasured(r.data)) : text;
}

/**
 * Carries the stored print over where this import saw nothing new (the file is gone for now, or its content is what it
 * was); true when the file's content is not what was stored.
 */
function keepPrint(next: AssetRow, old: AssetRow): boolean {
  if (next.file_size === null) {
    Object.assign(next, { file_at: old.file_at ?? null, file_size: old.file_size ?? null, file_mtime: old.file_mtime ?? null, file_hash: old.file_hash ?? null, file_commit: old.file_commit ?? null });
    return false;
  }
  if (old.file_size === null || old.file_size === undefined) return false;
  const sameContent = old.file_size === next.file_size && (old.file_mtime === next.file_mtime || (!!old.file_hash && old.file_hash === next.file_hash));
  if (sameContent) Object.assign(next, { file_at: old.file_at ?? null, file_commit: old.file_commit ?? null, file_hash: next.file_hash ?? old.file_hash ?? null });
  return !sameContent;
}

/**
 * Bulk upsert by id. Re-importing the same records changes nothing and appends no history (idempotent). What a record
 * leaves out stays as it is stored, so a call about one fact never takes the licence or the source away. An asset
 * may carry `media` (a media file's facts, `AssetMediaSchema`): validated here, stored as `media_json`. Every file is
 * looked for, so `home` says whose it is and the answer names the ones that are nowhere.
 */
export function importAssets(gameId: string, assets: AssetInput[], opts: ImportOpts = {}): WriteResult<ImportResult> {
  // Every file is found, read and hashed before the transaction opens, so a large import does not hold the store.
  const stamps: ReadonlyMap<string, AssetStamp> = Array.isArray(assets) && assets.length <= IMPORT_ASSETS_MAX
    ? stampAssets(gameId, assets, opts) : new Map();
  return run(gameId, opts, (db, at) => {
    if (!Array.isArray(assets) || assets.length === 0) refuse('assets must be a non-empty array');
    if (assets.length > IMPORT_ASSETS_MAX) refuse(`at most ${IMPORT_ASSETS_MAX} assets per import`);
    const who = byOf(opts.by);
    const seen = new Set<string>();
    const places = opts.places ?? placesOf(gameId);
    const homes = { game: 0, poof: 0, notFound: 0 }, lost: string[] = [];
    const when = at;
    const get = db.prepare('SELECT * FROM gs_assets WHERE game_id = ? AND id = ?');
    const rows = assets.map((a, i): { row: AssetRow; old: AssetRow | undefined; moved: boolean } => {
      const id = typeof a?.id === 'string' && ASSET_ID.test(a.id) ? a.id : refuse(`assets.${i}.id must be a relative path of 1..256 letters, digits, spaces, ".", "_", "-" or "/", without ".."`);
      if (seen.has(id)) refuse(`assets.${i}.id ${JSON.stringify(id)} appears twice`);
      seen.add(id);
      const old = get.get(gameId, id) as AssetRow | undefined;
      const row = { game_id: gameId, id, name: text(a.name, `assets.${i}.name`, true) } as AssetRow;
      for (const f of ASSET_FIELDS) row[f] = a[f] === undefined ? old?.[f] ?? null : text(a[f], `assets.${i}.${f}`) ?? null;
      const rel = assetPath(a, old) ?? id, stamp = stamps.get(rel), at = stamp?.home;
      row.home = homeFor(at, a.home, `assets.${i}`, rel, places) ?? null;
      Object.assign(row, { file_at: stamp ? when : null, file_size: stamp?.size ?? null, file_mtime: stamp?.mtime ?? null, file_hash: stamp?.hash ?? null, file_commit: stamp?.commit ?? null });
      homes[at ?? 'notFound']++;
      if (!at) lost.push(rel);
      // What was stored about another file says nothing of this one.
      const same = old && (old.path ?? old.id) === rel, moved = same ? keepPrint(row, old) : !!old && (!row.file_hash || row.file_hash !== old.file_hash);
      // A file that is gone for now is still whose it was.
      if (same) row.home ??= old.home;
      row.media_json = a.media === undefined ? keptMedia(old?.media_json ?? null, moved) : mediaJson(a.media, `assets.${i}.media`);
      return { row, old, moved };
    });
    const upsert = db.prepare(`INSERT INTO gs_assets (game_id, id, name, category, stage, licence, source, tool, model, path, media_json, home, file_at, file_size, file_mtime, file_hash, file_commit)
      VALUES (@game_id, @id, @name, @category, @stage, @licence, @source, @tool, @model, @path, @media_json, @home, @file_at, @file_size, @file_mtime, @file_hash, @file_commit)
      ON CONFLICT(game_id, id) DO UPDATE SET name = excluded.name, category = excluded.category, stage = excluded.stage,
        licence = excluded.licence, source = excluded.source, tool = excluded.tool, model = excluded.model, path = excluded.path,
        media_json = excluded.media_json, home = excluded.home, file_at = excluded.file_at, file_size = excluded.file_size,
        file_mtime = excluded.file_mtime, file_hash = excluded.file_hash, file_commit = excluded.file_commit`);
    let added = 0; let updated = 0; let unchanged = 0;
    for (const { row: r, old, moved } of rows) {
      if (!old) { added++; upsert.run(r); continue; }
      const same = !moved && old.name === r.name && ASSET_FIELDS.every((f) => old[f] === r[f]) && (old.media_json ?? null) === r.media_json && (old.home ?? null) === r.home;
      // The same content under a new date, or a row from before prints were kept: stored quietly.
      if (same) { unchanged++; if ((old.file_mtime ?? null) !== r.file_mtime) upsert.run(r); continue; }
      updated++; upsert.run(r);
    }
    const value: ImportResult = { added, updated, unchanged, homes, ...(lost.length ? { notFound: lost.slice(0, 20) } : {}) };
    if (added + updated === 0) return { value, changed: false };
    touchMeta(db, gameId, at);
    appendHistory(db, gameId, at, { who, kind: 'assets-imported', what: `Imported assets: ${added} new, ${updated} updated` });
    return { value, changed: true };
  });
}

export interface MetaInput {
  pitch?: string; genre?: string; engine?: string; phase?: string; launchAt?: string;
  /** What `launchAt` is ("Steam Next Fest", "Release"), 1..60 characters. */
  launchLabel?: string;
  /** The steps to launch (1..8, `MilestoneSchema`); stored sorted by date. */
  milestones?: Milestone[];
  by?: string;
}
const META_FIELDS = [
  ['pitch', 'pitch'], ['genre', 'genre'], ['engine', 'engine'], ['phase', 'phase'], ['launchAt', 'launch_at'],
  ['launchLabel', 'launch_label'], ['milestones', 'milestones_json'],
] as const;
export const LAUNCH_LABEL_MAX = 60;
const MilestonesSchema = z.array(MilestoneSchema).min(1).max(8);

/** Each issue as `path: message`, the zod message word for word. */
export function issuesText(prefix: string, issues: { path: string; message: string }[]): string {
  const at = (p: string) => (prefix && p ? `${prefix}.${p}` : prefix || p || 'value');
  return issues.map((i) => `${at(i.path)}: ${i.message}`).join('; ');
}

/** Milestones as stored: validated, sorted by date (ties keep their given order), as JSON. */
function milestonesJson(v: unknown): string {
  const r = runParse(MilestonesSchema, v);
  if (!r.ok) return refuse(issuesText('milestones', r.issues));
  return JSON.stringify([...r.value].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)));
}

/** Set the meta fields given; the ones omitted stay. The first `setMeta` (or any first write) onboards the game. */
export function setMeta(gameId: string, input: MetaInput, opts: WriteOpts = {}): WriteResult<{ onboarded: boolean; changed: string[] }> {
  return run(gameId, opts, (db, at) => {
    const who = byOf(input?.by);
    const given = META_FIELDS.filter(([k]) => input[k] !== undefined);
    if (given.length === 0) refuse(`give at least one of: ${META_FIELDS.map(([k]) => k).join(', ')}`);
    if (input.launchAt !== undefined && !IsoTime.safeParse(input.launchAt).success) refuse('launchAt must be an ISO-8601 UTC time (…Z)');
    const values = new Map<string, string>();
    for (const [k] of given) {
      if (k === 'milestones') { values.set(k, milestonesJson(input.milestones)); continue; }
      const v = text(input[k], k, true);
      if (k === 'launchLabel' && v.length > LAUNCH_LABEL_MAX) refuse(`launchLabel is longer than ${LAUNCH_LABEL_MAX} characters`);
      values.set(k, v);
    }
    const onboarded = touchMeta(db, gameId, at);
    const cur = db.prepare('SELECT * FROM gs_meta WHERE game_id = ?').get(gameId) as Record<string, string | null>;
    const changed: string[] = [];
    for (const [k, col] of given) {
      const v = values.get(k) as string;
      if (cur[col] === v) continue;
      db.prepare(`UPDATE gs_meta SET ${col} = ? WHERE game_id = ?`).run(v, gameId);
      changed.push(k);
    }
    if (!onboarded && changed.length === 0) return { value: { onboarded, changed }, changed: false };
    appendHistory(db, gameId, at, { who, kind: 'meta-set', what: onboarded && changed.length === 0 ? 'Onboarded' : `Set ${changed.join(', ')}` });
    return { value: { onboarded, changed }, changed: true };
  });
}

/* ------------------------------------------------------------ views (the agent) */

export interface ViewInput {
  /** An area id (`tech`) or a dimension id (`story.cast`; a renamed id means its new one). */
  target: string;
  /** The room at rest (an area target only), 1..`VIEW_ROOM_MAX` blocks. */
  room?: ViewBlock[];
  /** The hall when the room or decision is open, 1..`VIEW_HALL_MAX` blocks. */
  hall?: ViewBlock[];
  /** Delete the target's view (give it alone). */
  clear?: boolean;
  by?: string;
}

const AREA_LABEL = new Map(DEFAULT_DIMENSIONS.areas.map((a) => [a.id, a.label]));
const ViewBlocksInput = StatusViewSchema.pick({ room: true, hall: true });

/** The canonical target and whether it is an area. A retired or unknown target is refused. */
function viewTargetOf(v: unknown): { target: string; area: boolean } {
  if (typeof v !== 'string' || !v) return refuse('target is required: an area id (vision, play, story, systems, look, tech, ship, rights) or a dimension id');
  if (AREA_LABEL.has(v)) return { target: v, area: true };
  if (v in RETIRED_DIMENSIONS) return refuse(retiredReason(v));
  const id = currentDimensionId(v);
  if (id && isKnownDimension(id)) return { target: id, area: false };
  return refuse(`unknown view target ${JSON.stringify(v)}: give an area id (${[...AREA_LABEL.keys()].join(', ')}) or a dimension id in DEFAULT_DIMENSIONS`);
}

/** Every `{ asset }` image ref in the blocks (images, steps, cards). */
function assetRefsOf(blocks: readonly ViewBlock[]): string[] {
  const out: string[] = [];
  const take = (ref: unknown) => { if (ref && typeof ref === 'object' && 'asset' in ref) out.push(String((ref as { asset: string }).asset)); };
  for (const b of blocks) {
    if (b.type === 'images') b.items.forEach((i) => take(i.ref));
    else if (b.type === 'steps') b.items.forEach((i) => take(i.image));
    else if (b.type === 'cards') b.items.forEach((i) => take(i.image));
  }
  return out;
}

const blocksWord = (n: number) => `${n} block${n === 1 ? '' : 's'}`;

/**
 * Set (or clear) what a room and the hall show for one target. The view is replaced whole, never merged. Blocks are
 * validated by the contract's schemas (a refusal carries the zod path and message); every `{ asset }` image must be an
 * imported asset of this game. Writing the same view again changes nothing and appends no history.
 */
export interface ViewWriteResult { target: string; cleared: boolean; historyId?: number; removed?: string }

export function setView(gameId: string, input: ViewInput, opts: WriteOpts = {}): WriteResult<ViewWriteResult> {
  return run<ViewWriteResult>(gameId, opts, (db, at) => {
    const { target, area } = viewTargetOf(input?.target);
    const who = byOf(input.by);
    const label = area ? (AREA_LABEL.get(target) as string) : labelOf(target);
    const dimension = area ? undefined : target;
    if (input.clear !== undefined && input.clear !== true) refuse('clear must be true when given');
    if (input.clear) {
      if (input.room !== undefined || input.hall !== undefined) refuse('give clear: true alone, or room / hall to set the view');
      const r = db.prepare('DELETE FROM gs_views WHERE game_id = ? AND target = ?').run(gameId, target);
      if (r.changes === 0) return { value: { target, cleared: false }, changed: false };
      touchMeta(db, gameId, at);
      const historyId = appendHistory(db, gameId, at, { who, kind: 'view-set', dimension, what: `View cleared: ${label}` });
      return { value: { target, cleared: true, historyId }, changed: true };
    }
    if (input.room === undefined && input.hall === undefined) refuse('give room, hall or both (or clear: true)');
    if (!area && input.room !== undefined) refuse(`${target} is a decision: a decision view has no room, only a hall (a room belongs to an area: ${target.split('.')[0]})`);
    const parsed = runParse(ViewBlocksInput, { room: input.room, hall: input.hall });
    if (!parsed.ok) return refuse(issuesText('', parsed.issues));
    const { room, hall } = parsed.value;
    const refs = [...new Set(assetRefsOf([...(room ?? []), ...(hall ?? [])]))];
    if (refs.length) {
      const known = new Set((db.prepare(`SELECT id FROM gs_assets WHERE game_id = ? AND id IN (${refs.map(() => '?').join(', ')})`)
        .all(gameId, ...refs) as { id: string }[]).map((r) => r.id));
      const unknown = refs.filter((r) => !known.has(r));
      if (unknown.length) refuse(`unknown asset id${unknown.length === 1 ? '' : 's'} ${unknown.map((u) => JSON.stringify(u)).join(', ')}: import ${unknown.length === 1 ? 'it' : 'them'} with importAssets first, or use { path }`);
    }
    const roomJson = room ? JSON.stringify(room) : null;
    const hallJson = hall ? JSON.stringify(hall) : null;
    const old = db.prepare('SELECT room_json, hall_json, by FROM gs_views WHERE game_id = ? AND target = ?').get(gameId, target) as
      { room_json: string | null; hall_json: string | null; by: string } | undefined;
    if (old && old.room_json === roomJson && old.hall_json === hallJson && old.by === who) {
      return { value: { target, cleared: false }, changed: false };
    }
    db.prepare(`INSERT INTO gs_views (game_id, target, room_json, hall_json, by, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(game_id, target) DO UPDATE SET room_json = excluded.room_json, hall_json = excluded.hall_json,
        by = excluded.by, updated_at = excluded.updated_at`).run(gameId, target, roomJson, hallJson, who, at);
    touchMeta(db, gameId, at);
    const parts = [room ? `room ${blocksWord(room.length)}` : '', hall ? `hall ${blocksWord(hall.length)}` : ''].filter(Boolean).join(', ');
    const historyId = appendHistory(db, gameId, at, { who, kind: 'view-set', dimension, what: `View set: ${label} (${parts})` });
    const lost = [old?.room_json && !roomJson ? 'room' : '', old?.hall_json && !hallJson ? 'hall' : ''].filter(Boolean);
    const removed = lost.length ? `the ${lost.join(' and ')} view of ${label}: setView replaces both, give what should stay` : undefined;
    return { value: { target, cleared: false, historyId, ...(removed ? { removed } : {}) }, changed: true };
  });
}

/* ------------------------------------------------------------ the owner's click */

export interface OwnerAction {
  /** What waits for the agent (`InboxKind`), or `dismiss`: the owner takes a failed click off the list; the agent is told nothing. */
  kind: InboxKind | 'dismiss';
  /** `dismiss`: the failed click. */
  inboxId?: string;
  dimension?: string;
  problemId?: string;
  /**
   * The owner's own words beside the click, kept as `payload.note` for the agent and in the history line. Longer than
   * `TEXT_MAX` is refused, never cut. A dismissal takes none (nothing is sent).
   */
  note?: string;
  /** `answer` on a decision, or on an ask without choices: the answer. `move`: the target state (`open | confirmed | locked | na`). */
  value?: string;
  /** `answer` on a problem: one of its action's choice labels. */
  choice?: string;
  /** `recheck` / `reviewed`: the failed check, `evidence-<row>` or `judge-<catalog>` (the tail of its Hall id). */
  gate?: string;
  /** `recheck` / `reviewed` on a judge review: the time of the newest failure the owner read. Refused when there is a newer one. */
  seen?: string;
  /** `move` to confirmed or locked: the draft the owner read. It becomes the answer; refused when the stored draft is another. */
  draft?: string;
}

export const OWNER_MOVES = ['open', 'confirmed', 'locked', 'na'] as const;

export const GATE_KINDS = ['recheck', 'reviewed'] as const;
export type GateKind = (typeof GATE_KINDS)[number];
export const isGateKind = (k: unknown): k is GateKind => (GATE_KINDS as readonly unknown[]).includes(k);

interface FailedCheck { title: string; dimension?: string; catalog?: string }

/** The failed check a gate id names, when it still is the newest result; else a refusal that says what changed. */
function failedCheck(db: Database.Database, gameId: string, gate: string, seen: string | undefined): FailedCheck {
  const [, sort, key] = /^(evidence|judge)-(.+)$/.exec(gate) ?? refuse('gate must be evidence-<row> or judge-<catalog>');
  if (sort === 'evidence') {
    const e = db.prepare('SELECT rowid AS rid, * FROM gs_evidence WHERE game_id = ? AND rowid = ?').get(gameId, Number(key)) as (EvidenceRow & { rid: number }) | undefined;
    if (!e) refuse(`no check ${JSON.stringify(gate)} for ${gameId}`, 404);
    if (e.passed) refuse('that check passed; there is nothing to review', 409);
    const newest = evidenceOn(db, gameId, wireDimension(e.dimension)).filter((x) => x.name === e.name).at(-1);
    if (newest?.rid !== e.rid) refuse('there is a newer result for this check; read it first', 409);
    return { title: e.name, dimension: currentDimensionId(e.dimension) };
  }
  if (builtInGame(gameId)?.records !== 'all' || !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'judge_verdicts'").get()) refuse(`${gameId} has no judge reviews`, 404);
  const f = db.prepare(`SELECT count(*) AS n, max(j.judged_at) AS last FROM judge_verdicts j WHERE j.catalog_id = ? AND j.verdict = 'fail' AND j.judged_at =
    (SELECT max(m.judged_at) FROM judge_verdicts m WHERE m.catalog_id = j.catalog_id AND m.entity_id = j.entity_id AND m.step = j.step)`).get(key) as { n: number; last: string | null };
  if (!f.n) refuse(`no judged step of ${key} fails now; there is nothing to review`, 409);
  if (seen !== undefined && seen !== f.last) refuse('there is a newer judge review; read it first', 409);
  return { title: `the judge review of ${key}`, catalog: key };
}

/** A history line with the owner's note after it, so they can read their own words back. */
const withNote = (what: string, note: string | undefined) => (note ? `${what}. Your note: ${note}` : what);

/** The owner's answer to a failed check: ask for a fresh result, or mark it reviewed. The stored result never changes. */
function recordGateAction(db: Database.Database, gameId: string, at: string, kind: GateKind, input: OwnerAction): { inboxId: string; supersededId?: string; historyId: number } {
  if (input.dimension !== undefined || input.problemId !== undefined) refuse('a check is named by gate alone');
  const gate = text(input.gate, 'gate', true);
  const c = failedCheck(db, gameId, gate, text(input.seen, 'seen'));
  const note = text(input.note, 'note');
  const old = db.prepare(`SELECT id FROM gs_inbox WHERE game_id = ? AND state = 'pending' AND kind IN ('recheck', 'reviewed') AND CASE WHEN json_valid(payload_json) THEN json_extract(payload_json, '$.gate') END = ?`).all(gameId, gate) as { id: string }[];
  const payload = { gate, check: c.title, ...(c.catalog ? { catalog: c.catalog } : {}), applied: kind === 'recheck' ? `Asked for a recheck: ${c.title}` : `Marked reviewed: ${c.title}`, ...(note ? { note } : {}) };
  const inboxId = queueClick(db, gameId, at, { kind, dimension: c.dimension, payload, superseded: old.map((s) => s.id) });
  // PoF's own judge reviews exist without a project status: the click must not onboard one.
  if (hasStatus(db, gameId)) touchMeta(db, gameId, at);
  const historyId = appendHistory(db, gameId, at, {
    who: DECIDED_BY_OWNER, kind: 'owner-action', dimension: c.dimension,
    what: withNote(kind === 'recheck' ? `You asked for a recheck: ${c.title}` : `You marked a failed check reviewed: ${c.title}`, note),
  });
  return { inboxId, historyId, ...(old[0] ? { supersededId: old[0].id } : {}) };
}

/** One pending click for the agent; the still-pending clicks it replaces are settled as superseded. Call it inside a `run` transaction. */
export function queueClick(db: Database.Database, gameId: string, at: string, c: { kind: InboxKind; dimension?: string; problemId?: string; payload: Record<string, unknown>; superseded: string[] }): string {
  for (const id of c.superseded) {
    db.prepare(`UPDATE gs_inbox SET state = 'failed', settled_at = ?, settled_note = ? WHERE id = ? AND state = 'pending'`).run(at, SUPERSEDED_NOTE, id);
  }
  const inboxId = randomUUID();
  const expiresAt = new Date(Date.parse(at) + INBOX_TTL_MS).toISOString();
  db.prepare(`INSERT INTO gs_inbox (id, game_id, created_at, kind, dimension, problem_id, payload_json, state, expires_at, settled_at, settled_note)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, NULL, NULL)`).run(inboxId, gameId, at, c.kind, c.dimension ?? null, c.problemId ?? null, JSON.stringify(c.payload), expiresAt);
  return inboxId;
}

/**
 * The owner has dealt with a click the agent could not apply. The row keeps its state and the agent's reason; it only
 * stops being asked for. No inbox item is made. A second dismissal changes nothing.
 */
function dismissClick(db: Database.Database, gameId: string, at: string, input: OwnerAction): Change<OwnerActionResult> {
  if ([input.dimension, input.problemId, input.gate, input.value, input.choice, input.note].some((v) => v !== undefined)) refuse('a dismissal names the click by inboxId alone');
  const inboxId = text(input.inboxId, 'inboxId', true);
  const row = db.prepare('SELECT * FROM gs_inbox WHERE id = ? AND game_id = ?').get(inboxId, gameId) as InboxRow | undefined;
  if (!row) refuse(`no click ${JSON.stringify(inboxId)} for ${gameId}`, 404);
  if (row.state !== 'failed') refuse(`only a click the agent could not apply can be dismissed; this one is ${row.state}`, 409);
  if (row.settled_note === SUPERSEDED_NOTE) refuse('that click was replaced by your later answer; there is nothing to dismiss', 409);
  if (row.dismissed_at) return { value: { inboxId }, changed: false };
  db.prepare('UPDATE gs_inbox SET dismissed_at = ? WHERE id = ?').run(at, row.id);
  if (hasStatus(db, gameId)) touchMeta(db, gameId, at);
  const historyId = appendHistory(db, gameId, at, {
    who: DECIDED_BY_OWNER, kind: 'owner-action', dimension: row.dimension ?? undefined,
    what: `You dismissed your ${row.kind} click that could not be applied${row.settled_note ? `: ${row.settled_note}` : ''}`,
  });
  return { value: { inboxId, historyId }, changed: true };
}

export interface OwnerActionResult { inboxId: string; supersededId?: string; historyId?: number }

/**
 * The UI click. In ONE transaction: the decision change (when the click makes one), a history line, and a pending
 * inbox item for the agent. A still-pending item for the same decision (or problem) is settled `failed` with the note
 * "superseded", so exactly one click per target waits for the agent.
 */
export function recordOwnerAction(gameId: string, input: OwnerAction, opts: WriteOpts = {}): WriteResult<OwnerActionResult> {
  return run<OwnerActionResult>(gameId, opts, (db, at) => {
    const kind = input?.kind;
    if (kind === 'dismiss') return dismissClick(db, gameId, at, input);
    if (isGateKind(kind)) return { value: recordGateAction(db, gameId, at, kind, input), changed: true };
    if (kind !== 'answer' && kind !== 'decide-for-me' && kind !== 'move') refuse('kind must be answer, decide-for-me, move, recheck, reviewed or dismiss');
    if (!hasStatus(db, gameId)) refuse(`${gameId} has no status yet; nothing to act on`, 404);
    const hasDim = input.dimension !== undefined;
    const hasProblem = input.problemId !== undefined;
    if (hasDim === hasProblem) refuse('give exactly one of dimension or problemId');
    const value = text(input.value, 'value');
    const choice = text(input.choice, 'choice');
    const note = text(input.note, 'note');
    const payload: Record<string, unknown> = {};
    let line: HistoryLine;
    let dimension: string | undefined;
    let problemId: string | undefined;

    if (hasDim) {
      dimension = dimensionOf(input.dimension);
      const cur = readDecision(db, gameId, dimension);
      // Only a new answer typed by the owner changes where the answer came from; confirming, locking or accepting a
      // drafted answer keeps the file the agent cited, so the decision never forgets its provenance.
      const next: DecisionRow = { ...cur, ...(kind === 'answer' ? { source: 'ui' } : {}) };
      const label = labelOf(dimension);
      if (kind === 'answer') {
        const a = value ?? refuse('value (the answer) is required');
        // The owner may re-answer a decision they locked; it stays locked.
        Object.assign(next, { state: cur.state === 'locked' ? 'locked' : 'confirmed', answer: a, proposal: null, reason: keptReason(db, cur, a), decided_by: DECIDED_BY_OWNER, decided_at: at });
        Object.assign(payload, { value: a, applied: `Answered: ${a}` });
        line = { who: DECIDED_BY_OWNER, kind: 'owner-action', dimension, from: cur.answer, to: a, what: `You answered: ${label}` };
      } else if (kind === 'decide-for-me') {
        if (cur.state === 'locked') refuse(`${dimension} is locked; move it to confirmed first`, 409);
        if (cur.proposal) {
          Object.assign(next, { state: 'confirmed', answer: cur.proposal, proposal: null, reason: keptReason(db, cur, cur.proposal), decided_by: DECIDED_BY_AGENT, decided_at: at });
          Object.assign(payload, { applied: `Accepted the proposal: ${cur.proposal}` });
          line = { who: DECIDED_BY_OWNER, kind: 'owner-action', dimension, from: cur.answer, to: cur.proposal, what: `You let Claude Code decide: ${label}` };
        } else {
          Object.assign(payload, { applied: 'Asked Claude Code to decide; nothing proposed yet' });
          line = { who: DECIDED_BY_OWNER, kind: 'owner-action', dimension, what: `You asked Claude Code to decide: ${label}` };
        }
      } else {
        const to = (OWNER_MOVES as readonly string[]).includes(value ?? '') ? value as (typeof OWNER_MOVES)[number] : refuse(`value must be one of: ${OWNER_MOVES.join(', ')}`);
        if (to === 'open') Object.assign(next, { state: 'open', answer: null, proposal: null, reason: null, decided_by: null, decided_at: null });
        else if (to === 'na') Object.assign(next, { state: 'na', answer: null, proposal: null, reason: 'Marked not needed by you', decided_by: DECIDED_BY_OWNER, decided_at: at });
        else {
          const read = text(input.draft, 'draft');
          if (read !== undefined && read !== cur.proposal?.trim()) refuse('the draft changed since you opened it; read it again, then confirm', 409);
          // A draft on a decision that already had an answer replaces it: confirming a proposed decision confirms the draft.
          const drafted = read !== undefined || cur.state === 'proposed' ? cur.proposal : null;
          const a = drafted ?? cur.answer ?? cur.proposal ?? refuse(`${dimension} has no answer or proposal to ${to === 'locked' ? 'lock' : 'confirm'}`, 409);
          Object.assign(next, { state: to, answer: a, proposal: null, reason: keptReason(db, cur, a), decided_by: DECIDED_BY_OWNER, decided_at: at });
        }
        Object.assign(payload, { applied: `Moved from ${cur.state} to ${to}` });
        line = { who: DECIDED_BY_OWNER, kind: 'owner-action', dimension, from: cur.state, to, what: `You moved ${label} to ${to}` };
      }
      Object.assign(payload, { from: cur.state, to: next.state });
      saveDecision(db, next, at);
    } else {
      const p = db.prepare('SELECT * FROM gs_problems WHERE game_id = ? AND id = ?').get(gameId, input.problemId) as ProblemRow | undefined;
      if (!p) refuse(`no problem ${JSON.stringify(input.problemId)} for ${gameId}`, 404);
      if (p.status !== 'open') refuse(`problem ${p.id} is already fixed`, 409);
      problemId = p.id;
      dimension = p.dimension;
      if (kind === 'move') refuse('a problem cannot be moved; answer it or let Claude Code decide');
      const asked = storedAction(p.action_json);
      if (kind === 'answer' && asked?.needsHuman && !asked.choices.length) {
        // An ask without choices is answered in the owner's words.
        if (choice !== undefined) refuse(`problem ${p.id} offers no choices`);
        const a = value ?? refuse('value (the answer) is required');
        Object.assign(payload, { value: a, applied: `Answered: ${a}` });
        line = { who: DECIDED_BY_OWNER, kind: 'owner-action', dimension, to: a, what: `You answered "${a}" for: ${p.title}` };
      } else if (kind === 'answer') {
        const choices = asked?.choices ?? [];
        const c = choice ?? refuse('choice is required');
        const hit = choices.find((x) => x.label === c) ?? refuse(choices.length ? `choice must be one of: ${choices.map((x) => x.label).join(', ')}` : `problem ${p.id} offers no choices`);
        Object.assign(payload, { choice: hit.label, then: hit.then, applied: `Chose: ${hit.label}` });
        line = { who: DECIDED_BY_OWNER, kind: 'owner-action', dimension, to: hit.label, what: `You chose "${hit.label}" for: ${p.title}` };
      } else {
        Object.assign(payload, { applied: 'Asked Claude Code to decide' });
        line = { who: DECIDED_BY_OWNER, kind: 'owner-action', dimension, what: `You asked Claude Code to decide: ${p.title}` };
      }
    }

    if (note) Object.assign(payload, { note });
    line.what = withNote(line.what, note);

    const superseded = (problemId
      ? db.prepare(`SELECT id FROM gs_inbox WHERE game_id = ? AND state = 'pending' AND problem_id = ?`).all(gameId, problemId)
      : db.prepare(`SELECT id FROM gs_inbox WHERE game_id = ? AND state = 'pending' AND dimension = ? AND problem_id IS NULL AND kind NOT IN ('recheck', 'reviewed')`).all(gameId, dimension)) as { id: string }[];
    const inboxId = queueClick(db, gameId, at, { kind, dimension: problemId ? undefined : dimension, problemId, payload, superseded: superseded.map((s) => s.id) });
    touchMeta(db, gameId, at);
    const historyId = appendHistory(db, gameId, at, line);
    return { value: { inboxId, historyId, ...(superseded[0] ? { supersededId: superseded[0].id } : {}) }, changed: true };
  });
}

/* ------------------------------------------------------------ the inbox (the agent) */

const settlerOf = (row: InboxRow) => (row.state === 'expired' ? 'expiry' : row.settled_note === SUPERSEDED_NOTE ? 'a newer click' : 'the agent');

/** Settle a pending item. An item that is already settled is never overwritten: the refusal names who settled it. */
export function ackInbox(gameId: string, input: { id: string; state: 'applied' | 'failed'; note?: string; by?: string }, opts: WriteOpts = {}): WriteResult<{ id: string; state: 'applied' | 'failed'; historyId: number }> {
  // Overdue items expire first (its own write), so an ack can never revive an expired click.
  const exp = expireInbox(opts.now ?? new Date(), { ...opts, gameId });
  if (!exp.ok) return exp;
  return run(gameId, opts, (db, at) => {
    const state = input?.state === 'applied' || input?.state === 'failed' ? input.state : refuse('state must be applied or failed');
    const note = text(input.note, 'note');
    const who = byOf(input.by);
    const row = db.prepare('SELECT * FROM gs_inbox WHERE id = ? AND game_id = ?').get(input.id, gameId) as InboxRow | undefined;
    if (!row) refuse(`no inbox item ${JSON.stringify(input.id)} for ${gameId}`, 404);
    if (row.state !== 'pending') {
      refuse(`already settled by ${settlerOf(row)}: ${row.state} at ${row.settled_at}${row.settled_note ? ` (${row.settled_note})` : ''}`, 409);
    }
    const r = db.prepare(`UPDATE gs_inbox SET state = ?, settled_at = ?, settled_note = ? WHERE id = ? AND state = 'pending'`).run(state, at, note ?? null, row.id);
    if (r.changes !== 1) refuse('already settled', 409);
    const thought = row.kind === 'thought';
    touchMeta(db, gameId, at);
    // `applied` on a thought means only "read". `failed` stops the thought.
    if (thought && state === 'failed') thoughtNotWorked(db, row, at, note);
    const did = thought
      ? (state === 'applied' ? 'Read your thought message' : 'Could not work your thought')
      : `${state === 'applied' ? 'Applied' : 'Could not apply'} your ${row.kind} click`;
    const historyId = appendHistory(db, gameId, at, {
      who, kind: 'inbox-settled', dimension: row.dimension ?? undefined, to: state, what: `${did}${note ? `: ${note}` : ''}`,
    });
    return { value: { id: row.id, state, historyId }, changed: true };
  });
}

/**
 * A WRITE: every pending item whose `expires_at` is at or before `now` becomes `expired`, with a history line each.
 * `opts.gameId` limits it to one game; without it, every game is swept. Every read of the status comes through here, so
 * it takes the write lock only when something is due.
 */
export function expireInbox(now: Date, opts: WriteOpts & { gameId?: string } = {}): WriteResult<{ expired: string[] }> {
  const db = opts.db ?? getStatusDb();
  if (opts.db) ensureStatusTables(db);
  const at = now.toISOString();
  const due = () => (opts.gameId
    ? db.prepare(`SELECT * FROM gs_inbox WHERE state = 'pending' AND expires_at <= ? AND game_id = ?`).all(at, opts.gameId)
    : db.prepare(`SELECT * FROM gs_inbox WHERE state = 'pending' AND expires_at <= ?`).all(at)) as InboxRow[];
  let rows: InboxRow[];
  try {
    if (due().length === 0) return { ok: true, data: { expired: [] } };
    rows = db.transaction(() => {
      const late = due();
      for (const r of late) {
        db.prepare(`UPDATE gs_inbox SET state = 'expired', settled_at = ?, settled_note = 'expired' WHERE id = ? AND state = 'pending'`).run(at, r.id);
        appendHistory(db, r.game_id, at, {
          who: 'Poof', kind: 'inbox-expired', dimension: r.dimension ?? undefined,
          what: r.kind === 'thought'
            ? `A thought message from ${r.created_at.slice(0, 10)} expired before your session read it`
            : `Your ${r.kind} click from ${r.created_at.slice(0, 10)} expired before Claude Code read it`,
        });
        if (r.kind === 'thought') thoughtNotRead(db, r, at, INBOX_TTL_MS / 86_400_000);
      }
      return late;
    }).immediate();
  } catch (e) {
    logger.error('[status] expiring clicks failed, nothing was changed:', e);
    return { ok: false, error: `inbox expiry failed, nothing was changed: ${e instanceof Error ? e.message : String(e)}`, status: 500 };
  }
  if (!db.inTransaction) for (const g of new Set(rows.map((r) => r.game_id))) publishStatusChanged(g, at);
  return { ok: true, data: { expired: rows.map((r) => r.id) } };
}

/** Inbox items of a game, oldest first, optionally by state. A read: run `expireInbox` first for a fresh view. */
export function listInbox(gameId: string, state: string | undefined, opts: Pick<WriteOpts, 'db'> = {}): InboxRow[] {
  const db = opts.db ?? getStatusDb();
  return (state
    ? db.prepare('SELECT * FROM gs_inbox WHERE game_id = ? AND state = ? ORDER BY created_at, rowid').all(gameId, state)
    : db.prepare('SELECT * FROM gs_inbox WHERE game_id = ? ORDER BY created_at, rowid').all(gameId)) as InboxRow[];
}
