/**
 * Saves. Two layers:
 *  - the battle payload (`toSavePayload` / `fromSavePayload`): `{ v, state }`, checked against the
 *    state schema and the content it must resume on;
 *  - the `pof.save/1` envelope (`makeSave` / `verifySave` / `openSave`): any game payload, its
 *    `hash` = sha256 of the payload's canonical JSON.
 * A `v` newer than the reader knows is refused ("written by a newer version"), never half-read.
 * An older `v` goes through a migration chain. Nothing here throws; nothing reads a clock (the
 * caller passes `at`).
 */
import { parseSave, SAVE_FORMAT, type SaveDoc } from '@pof-std/contracts';
import type { Content } from './content.ts';
import { sha256Hex, tryCanonicalJson } from './hash.ts';
import { fail, issue, ok, type EngineIssue, type Result } from './result.ts';
import { BATTLE_STATE_V, BattleStateSchema, type BattleState } from './state.ts';

/** The battle payload's own version (the `v` inside the payload). */
export const BATTLE_PAYLOAD_V = 1;

export interface BattlePayload {
  v: number;
  state: BattleState;
}

export function toSavePayload(state: BattleState): BattlePayload {
  return { v: BATTLE_PAYLOAD_V, state: JSON.parse(JSON.stringify(state)) as BattleState };
}

function newer(path: string, v: number, known: number): EngineIssue {
  return issue(path, `written by a newer version (v ${v}; this reader knows up to v ${known})`, 'newer');
}

/** Read a battle payload back, checked against the content it resumes on. */
export function fromSavePayload(payload: unknown, content: Content): Result<BattleState> {
  if (typeof payload !== 'object' || payload === null) return fail([issue('', 'payload must be an object')]);
  const v = (payload as { v?: unknown }).v;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return fail([issue('v', 'v must be a positive integer')]);
  if (v > BATTLE_PAYLOAD_V) return fail([newer('v', v, BATTLE_PAYLOAD_V)]);
  const parsed = BattleStateSchema.safeParse((payload as { state?: unknown }).state);
  if (!parsed.success) {
    return fail(parsed.error.issues.map((i) => issue(['state', ...i.path.map(String)].join('.'), i.message)));
  }
  const s = parsed.data;
  const issues: EngineIssue[] = [];
  if (s.v !== BATTLE_STATE_V) issues.push(issue('state.v', `unknown state version ${s.v}`));
  if (content.battles[s.battleId] === undefined) issues.push(issue('state.battleId', `content has no battle ${JSON.stringify(s.battleId)}`, 'unknown-ref'));
  const uids = new Set<string>();
  s.units.forEach((u, i) => {
    if (uids.has(u.uid)) issues.push(issue(`state.units.${i}.uid`, `duplicate uid ${u.uid}`, 'duplicate'));
    uids.add(u.uid);
    if (content.units[u.def] === undefined) issues.push(issue(`state.units.${i}.def`, `content has no unit ${JSON.stringify(u.def)}`, 'unknown-ref'));
    u.statuses.forEach((st, j) => {
      if (content.statuses[st.id] === undefined) issues.push(issue(`state.units.${i}.statuses.${j}.id`, `content has no status ${JSON.stringify(st.id)}`, 'unknown-ref'));
    });
  });
  const known = (path: string, uid: string | undefined): void => {
    if (uid !== undefined && !uids.has(uid)) issues.push(issue(path, `no unit ${JSON.stringify(uid)} in the state`, 'unknown-ref'));
  };
  known('state.active', s.active);
  s.queue.forEach((q, i) => known(`state.queue.${i}`, q));
  for (const key of ['intent', 'action'] as const) {
    const a = s[key];
    if (a === undefined) continue;
    known(`state.${key}.actor`, a.actor);
    a.targets.forEach((t, i) => known(`state.${key}.targets.${i}`, t));
    if (content.skills[a.skill] === undefined) issues.push(issue(`state.${key}.skill`, `content has no skill ${JSON.stringify(a.skill)}`, 'unknown-ref'));
  }
  // A phase nobody could continue is refused here, not found out by a player whose every choice is turned down.
  if (s.phase === 'command') {
    const actor = s.units.find((u) => u.uid === s.active);
    if (actor === undefined || actor.side !== 'allies' || actor.hp <= 0) issues.push(issue('state.active', 'a command phase needs a living ally whose turn it is'));
  }
  if (s.phase === 'ended' && s.winner === undefined) issues.push(issue('state.winner', 'an ended battle needs its winner'));
  if (s.phase === 'timing' && (s.timing === undefined || s.action === undefined)) issues.push(issue('state.timing', 'a timing phase needs timing and action'));
  if (s.phase === 'intent' && (s.intent === undefined || s.resumeAt === undefined)) issues.push(issue('state.intent', 'an intent phase needs intent and resumeAt'));
  return issues.length > 0 ? fail(issues) : ok(s);
}

/** Step `n -> n+1` of a payload schema. */
export type Migration = (payload: unknown) => unknown;

/**
 * Run a payload from `fromV` to `toV` through `chain[v]` (each `v -> v+1`). Refuses a newer
 * `fromV`, a missing step, and a step that throws.
 */
export function migrate(payload: unknown, fromV: number, toV: number, chain: Readonly<Record<number, Migration>>): Result<unknown> {
  if (!Number.isInteger(fromV) || !Number.isInteger(toV) || fromV < 1 || toV < 1) return fail([issue('v', 'versions must be positive integers')]);
  if (fromV > toV) return fail([newer('v', fromV, toV)]);
  let p = payload;
  for (let v = fromV; v < toV; v++) {
    const m = chain[v];
    if (m === undefined) return fail([issue('v', `no migration from v ${v} to v ${v + 1}`, 'no-migration')]);
    try {
      p = m(p);
    } catch (e) {
      return fail([issue('v', `migration v ${v} -> v ${v + 1} failed: ${e instanceof Error ? e.message : String(e)}`, 'migration-failed')]);
    }
  }
  return ok(p);
}

export interface MakeSaveInput {
  v: number;
  gameId: string;
  gameRev: string;
  slot: string;
  /** ISO-8601 UTC, supplied by the host (the core owns no clock). */
  at: string;
  playMs: number;
  payload: unknown;
}

/** Build a `pof.save/1` document: hash the canonical payload and check the envelope. */
export function makeSave(input: MakeSaveInput): Result<SaveDoc> {
  const text = tryCanonicalJson(input.payload);
  if (!text.ok) return fail(text.issues.map((i) => ({ ...i, path: i.path === '' ? 'payload' : `payload.${i.path}` })));
  const doc = {
    format: SAVE_FORMAT,
    v: input.v,
    gameId: input.gameId,
    gameRev: input.gameRev,
    slot: input.slot,
    at: input.at,
    playMs: input.playMs,
    payload: JSON.parse(text.value) as unknown,
    hash: sha256Hex(text.value),
  };
  const parsed = parseSave(doc);
  return parsed.ok ? ok(parsed.value) : fail(parsed.issues.map((i) => issue(i.path, i.message)));
}

/** Check a `pof.save/1` document's shape and that its hash matches its payload. */
export function verifySave(doc: unknown): Result<SaveDoc> {
  const parsed = parseSave(doc);
  if (!parsed.ok) return fail(parsed.issues.map((i) => issue(i.path, i.message)));
  const text = tryCanonicalJson(parsed.value.payload);
  if (!text.ok) return fail([issue('payload', 'payload is not JSON', 'not-json')]);
  const hash = sha256Hex(text.value);
  if (hash !== parsed.value.hash) {
    return fail([issue('hash', 'the payload does not match its hash (damaged or edited)', 'hash-mismatch')]);
  }
  return ok(parsed.value);
}

export interface OpenedSave {
  doc: SaveDoc;
  /** The payload at the reader's version (migrated when the save was older). */
  payload: unknown;
  /** The `v` the save was written at, when it was migrated. */
  migratedFrom?: number;
}

/** Verify a save, refuse a newer `v`, and migrate an older one up to `v`. */
export function openSave(doc: unknown, reader: { v: number; chain?: Readonly<Record<number, Migration>> }): Result<OpenedSave> {
  const verified = verifySave(doc);
  if (!verified.ok) return verified;
  const d = verified.value;
  if (d.v > reader.v) return fail([newer('v', d.v, reader.v)]);
  if (d.v === reader.v) return ok({ doc: d, payload: d.payload });
  const m = migrate(d.payload, d.v, reader.v, reader.chain ?? {});
  return m.ok ? ok({ doc: d, payload: m.value, migratedFrom: d.v }) : m;
}
