import { stampProductionEntries } from '@/lib/game-status/nodeTimes';
/**
 * Server-only: the agent's writes to what a game is MADE of and what is being done on it (`production.ts` in
 * `@pof-std/contracts`). Same rules as `writes.ts`: validated first, one transaction, a history line, `status.changed`
 * after the commit; a refusal changes nothing.
 *
 *  - `setProduction { acts?, characters?, inventory?, metrics?, economy?, achievements?, by? }`: each part given
 *    replaces that part whole; parts left out keep what is stored (`economy`: the ledger's items beside the decision
 *    cards, each quoting its sentence; `achievements`: the game's achievements with their stages). The result is validated as one (every act a character or an item names must exist). Writing
 *    the same production again changes nothing and appends no history. `basedOn { <part>: mark }` refuses a part
 *    changed since it was read, and `removed` says what the parts given no longer hold (`./productionGuard`). The answer's `notProven` lists what the given
 *    parts report done (beats, coverage items, inventory items, achievements built) with no `proof` that stands.
 *  - `logWork { id?, title?, state, room?, note?, by?, thoughtId? }`: start or plan a run (no id: a new one, `title`
 *    required) or move one (`id`); `thoughtId` links the run to the owner's thought it works (`writeWork` is the same
 *    body for a caller already in a transaction, the thoughts store). A run that reaches `done` or `failed` gets its end time; a history line is written when a run
 *    starts and when its state changes, never for a note alone (a heartbeat).
 *  - `recordMetric { id, label?, kind?, value, unit?, target?, better?, device?, note?, at?, by? }`: record one tech
 *    indicator as just measured. A new id needs label and kind; a known id keeps what is not given, and its previous
 *    numeric value moves into `history` (the last `METRIC_HISTORY_MAX`). A history line is written when an indicator
 *    is first recorded, crosses its target or can no longer be held against it, never for a routine re-measure.
 */
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  FACETS, METRIC_HISTORY_MAX, PLAN_ROOM_IDS, ProductionBodySchema, WorkStateSchema, refineProduction, runParse,
  type AchievementsPart, type EconomyEntry, type InventoryGroup, type ProductionAct, type ProductionCharacter, type TechMetric,
  type WorkState,
} from '@pof-std/contracts';
import { removedBy, staleParts } from './productionGuard';
import { PRODUCTION_PARTS as PARTS, PRODUCTION_REQUIRED, readStoredProduction, type StoredProduction } from './productionRead';
import { achievementProof, fileReader, partProof, type ProofRead } from './proof';
import { appendHistory, byOf, issuesText, refuse, run, touchMeta, type WriteOpts, type WriteResult } from './writes';
import type { ProductionRow, WorkRow } from './statusDb';

export interface ProductionInput {
  acts?: ProductionAct[];
  characters?: ProductionCharacter[];
  inventory?: InventoryGroup[];
  metrics?: TechMetric[];
  economy?: EconomyEntry[];
  achievements?: AchievementsPart;
  /** `{ <part>: mark }`: the version each given part was read at. */
  basedOn?: Record<string, string>;
  by?: string;
}

const ProductionInputSchema = ProductionBodySchema.superRefine(refineProduction);
/** The parts every stored production carries (the later parts are optional: absent = none written). */
const EMPTY = { acts: [], characters: [], inventory: [], metrics: [] };
const partJson = (body: Record<string, unknown>, k: (typeof PARTS)[number]): string =>
  JSON.stringify(body[k] ?? (k in EMPTY ? [] : null));
type Body = ReturnType<typeof ProductionInputSchema.parse>;

/** Every `{ asset }` image the production names must be an imported asset of the game. */
function checkAssets(db: Database.Database, gameId: string, body: Body): void {
  const refs = [...new Set([
    ...body.characters.map((c) => c.image),
    ...body.inventory.flatMap((g) => g.items.map((i) => i.image)),
    ...(body.achievements?.items ?? []).map((a) => a.image),
  ].flatMap((im) => (im && 'asset' in im ? [im.asset] : [])))];
  if (!refs.length) return;
  const known = new Set((db.prepare(`SELECT id FROM gs_assets WHERE game_id = ? AND id IN (${refs.map(() => '?').join(', ')})`)
    .all(gameId, ...refs) as { id: string }[]).map((r) => r.id));
  const unknown = refs.filter((r) => !known.has(r));
  if (unknown.length) refuse(`unknown asset id ${unknown.map((u) => JSON.stringify(u)).join(', ')}: import it with importAssets first, or use { path }`);
}

interface Read { old?: ProductionRow; stored: StoredProduction; base: Record<string, unknown> }

/** The stored body as far as it can be read: a lost part is not in `base`. */
function readBody(db: Database.Database, gameId: string): Read {
  const old = db.prepare('SELECT * FROM gs_production WHERE game_id = ?').get(gameId) as ProductionRow | undefined;
  const stored = readStoredProduction(old), lost = stored.lost === 'all' ? [] : stored.lost;
  const healthy = Object.fromEntries(Object.entries(stored.raw).filter(([k]) => (PARTS as readonly string[]).includes(k) && !(lost as string[]).includes(k)));
  return { old, stored, base: { ...EMPTY, ...healthy } };
}

/** A row lost as a whole is repaired by writing it again; a partial write would pass for all the game has. */
function refuseWhole({ stored }: Read, given: readonly string[]): void {
  if (stored.lost === 'all' && !PRODUCTION_REQUIRED.every((k) => given.includes(k))) {
    refuse('the stored production can not be read. Write it again with setProduction: give acts, characters and inventory together (and metrics, economy, achievements if the game has them)', 409);
  }
}

/** Validate what is written. A lost part that is not given stays as it is stored, so the page keeps saying it is lost. */
function validated({ stored }: Read, next: Record<string, unknown>, given: readonly string[]) {
  const lost = (stored.lost === 'all' ? [] : stored.lost).filter((k) => !given.includes(k));
  // With the acts lost, nothing can be checked against them.
  const parsed = runParse(lost.includes('acts') ? ProductionBodySchema : ProductionInputSchema, next);
  if (!parsed.ok) return refuse(issuesText('', parsed.issues));
  const kept = Object.fromEntries(lost.map((k) => [k, stored.raw[k]]));
  return { body: parsed.value, json: JSON.stringify({ ...parsed.value, ...kept }) };
}

function storeBody(db: Database.Database, gameId: string, json: string, who: string, at: string): void {
  db.prepare(`INSERT INTO gs_production (game_id, body_json, by, updated_at) VALUES (?, ?, ?, ?)
    ON CONFLICT(game_id) DO UPDATE SET body_json = excluded.body_json, by = excluded.by, updated_at = excluded.updated_at`).run(gameId, json, who, at);
  touchMeta(db, gameId, at);
}

export interface ProductionWriteResult {
  changed: string[]; historyId?: number;
  /** What the parts given here no longer hold (ids and names, with a count). */
  removed?: string;
  /** What the parts given here report done, or built, that no readable file shows. */
  notProven?: string;
}

const NOT_PROVEN_SHOWN = 8;

const listed = (gaps: readonly string[]): string =>
  `${gaps.slice(0, NOT_PROVEN_SHOWN).join('; ')}${gaps.length > NOT_PROVEN_SHOWN ? ` (and ${gaps.length - NOT_PROVEN_SHOWN} more)` : ''}`;

/** Each claim of the given parts, named as the writer can find it again. */
function claims(given: readonly string[], body: Body): [string, { state: string; proof?: string }][] {
  return [
    ...(given.includes('acts') ? body.acts.flatMap((a) => (a.beats ?? []).map((b): [string, typeof b] => [`act "${a.id}" beat "${b.label}"`, b])) : []),
    ...(given.includes('characters') ? body.characters.flatMap((c) => FACETS.flatMap((f) => (c.facets[f]?.items ?? []).map((i): [string, typeof i] => [`character "${c.id}" ${f} "${i.label}"`, i]))) : []),
    ...(given.includes('inventory') ? body.inventory.flatMap((g) => g.items.map((i): [string, typeof i] => [`"${g.id}" item "${i.name}"`, i])) : []),
  ];
}

function notProven(given: readonly string[], body: Body, file: ProofRead): { notProven?: string } {
  const items = claims(given, body).flatMap(([name, claim]) => { const { why } = partProof(claim, file); return why ? [`${name}: ${why}`] : []; });
  const built = given.includes('achievements') ? body.achievements?.items.filter((a) => a.stages.implemented === 'done') ?? [] : [];
  const achievements = built.flatMap((a) => { const { why } = achievementProof(a, file); return why ? [`"${a.id}": ${why}`] : []; });
  const said = [
    items.length ? `Recorded, but ${items.length} reported done ${items.length === 1 ? 'is' : 'are'} not proven: ${listed(items)}.` : '',
    achievements.length ? `Recorded, but ${achievements.length} of the achievements reported built are not proven: ${listed(achievements)}.` : '',
  ].filter(Boolean);
  return said.length ? { notProven: `${said.join(' ')} Name a file in the game's folder or Poof's in each one's proof.` } : {};
}

export function setProduction(gameId: string, input: ProductionInput, opts: WriteOpts = {}): WriteResult<ProductionWriteResult> {
  return run<ProductionWriteResult>(gameId, opts, (db, at) => {
    const given = PARTS.filter((k) => input?.[k] !== undefined);
    if (!given.length) refuse('give acts, characters, inventory, metrics, economy, achievements or any of them (each replaces that part whole)');
    const who = byOf(input.by);
    const read = readBody(db, gameId), { old, base } = read;
    refuseWhole(read, given);
    const stale = staleParts(input.basedOn, given, read.stored.production);
    if (stale) refuse(stale.error, stale.status);
    const next = { ...base, ...Object.fromEntries(given.map((k) => [k, input[k]])) };
    const { body, json } = validated(read, next, given);
    checkAssets(db, gameId, body);
    const gaps = () => notProven(given, body, fileReader(gameId, opts.places));
    if (old && old.body_json === json && old.by === who) return { value: { changed: [], ...gaps() }, changed: false };
    const before = read.stored.raw;
    const changed = PARTS.filter((k) => partJson(before, k) !== partJson(body, k));
    storeBody(db, gameId, json, who, at);
    stampProductionEntries(db, gameId, at, body, read.stored.production);
    const counts = [
      `${body.acts.length} acts, ${body.characters.length} characters, ${body.inventory.length} groups, ${body.metrics.length} indicators`,
      ...(body.economy ? [`${body.economy.length} economy items`] : []),
      ...(body.achievements ? [`${body.achievements.items.length} achievements`] : []),
    ].join(', ');
    const historyId = appendHistory(db, gameId, at, {
      who, kind: 'production-set', what: `Production set: ${changed.length ? changed.join(', ') : 'unchanged parts rewritten'} (${counts})`,
    });
    return { value: { changed, historyId, ...removedBy(given, read.stored.production, body), ...gaps() }, changed: true };
  });
}

export interface WorkInput {
  id?: string;
  title?: string;
  state: WorkState;
  room?: string;
  note?: string;
  by?: string;
  /** The owner's thought this run works (`t-<8 hex>`); kept when an update leaves it out. */
  thoughtId?: string;
}

const TERMINAL: ReadonlySet<WorkState> = new Set(['done', 'failed']);
const short = (v: unknown, field: string, max: number): string | undefined => {
  if (v === undefined) return undefined;
  if (typeof v !== 'string' || !v.trim()) refuse(`${field} must be a non-empty string`);
  const t = (v as string).trim();
  return t.length > max ? refuse(`${field} is longer than ${max} characters`) : t;
};

export interface WorkWriteResult { id: string; state: WorkState; historyId?: number }

const THOUGHT_ID = /^t-[0-9a-f]{8}$/;

export function logWork(gameId: string, input: WorkInput, opts: WriteOpts = {}): WriteResult<WorkWriteResult> {
  return run<WorkWriteResult>(gameId, opts, (db, at) => writeWork(db, gameId, at, input));
}

/**
 * `logWork`'s body, for a caller already inside a status transaction (the thoughts store mirrors a thought onto its
 * run in the same transaction). `history: false` skips the `work-logged` line: the caller writes its own.
 */
export function writeWork(
  db: Database.Database, gameId: string, at: string, input: WorkInput, opts: { history?: boolean } = {},
): { value: WorkWriteResult; changed: true } {
  const withHistory = opts.history !== false;
  const st = WorkStateSchema.safeParse(input?.state);
  if (!st.success) refuse(`state must be one of: ${WorkStateSchema.options.join(', ')}`);
  const state = st.data as WorkState;
  const title = short(input.title, 'title', 120);
  const note = short(input.note, 'note', 400);
  const room = input.room === undefined ? undefined
    : (PLAN_ROOM_IDS as readonly string[]).includes(input.room) ? input.room : refuse(`room must be one of: ${PLAN_ROOM_IDS.join(', ')}`);
  const thoughtId = input.thoughtId === undefined ? undefined
    : typeof input.thoughtId === 'string' && THOUGHT_ID.test(input.thoughtId) ? input.thoughtId : refuse('thoughtId must be t-<8 hex>');
  const ended = TERMINAL.has(state) ? at : null;
  if (input.id === undefined) {
    if (!title) refuse('title is required to start a run (give id to update one)');
    const who = byOf(input.by);
    const id = `w-${randomUUID().slice(0, 8)}`;
    db.prepare(`INSERT INTO gs_work (game_id, id, title, by, state, room, note, started_at, updated_at, ended_at, thought_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(gameId, id, title, who, state, room ?? null, note ?? null, at, at, ended, thoughtId ?? null);
    touchMeta(db, gameId, at);
    if (!withHistory) return { value: { id, state }, changed: true };
    const historyId = appendHistory(db, gameId, at, { who, kind: 'work-logged', to: state, what: `Work ${state === 'running' ? 'started' : state}: ${title}` });
    return { value: { id, state, historyId }, changed: true };
  }
  const cur = db.prepare('SELECT * FROM gs_work WHERE game_id = ? AND id = ?').get(gameId, input.id) as WorkRow | undefined;
  if (!cur) refuse(`no work run ${JSON.stringify(input.id)} for ${gameId}`, 404);
  const who = input.by === undefined ? cur.by : byOf(input.by);
  db.prepare(`UPDATE gs_work SET title = ?, by = ?, state = ?, room = ?, note = ?, updated_at = ?, ended_at = ?, thought_id = ? WHERE game_id = ? AND id = ?`)
    .run(title ?? cur.title, who, state, room ?? cur.room, note ?? cur.note, at, TERMINAL.has(state) ? (TERMINAL.has(cur.state as WorkState) && cur.ended_at ? cur.ended_at : at) : null, thoughtId ?? cur.thought_id, gameId, cur.id);
  touchMeta(db, gameId, at);
  if (cur.state === state || !withHistory) return { value: { id: cur.id, state }, changed: true };
  const historyId = appendHistory(db, gameId, at, {
    who, kind: 'work-logged', from: cur.state, to: state, what: `Work ${state}: ${title ?? cur.title}${note && TERMINAL.has(state) ? ` (${note})` : ''}`,
  });
  return { value: { id: cur.id, state, historyId }, changed: true };
}

export interface MetricInput {
  id: string;
  label?: string;
  kind?: TechMetric['kind'];
  value: number | string;
  unit?: string;
  target?: number;
  better?: 'higher' | 'lower';
  device?: string;
  note?: string;
  /** When it was measured; defaults to now. */
  at?: string;
  by?: string;
}

export interface MetricWriteResult { id: string; met?: boolean; historyId?: number }

/** Whether a numeric indicator meets its target; undefined when it has no target or no direction. */
export function metricMet(m: Pick<TechMetric, 'value' | 'target' | 'better'>): boolean | undefined {
  if (typeof m.value !== 'number' || m.target === undefined || !m.better) return undefined;
  return m.better === 'higher' ? m.value >= m.target : m.value <= m.target;
}

export function recordMetric(gameId: string, input: MetricInput, opts: WriteOpts = {}): WriteResult<MetricWriteResult> {
  return run<MetricWriteResult>(gameId, opts, (db, at) => {
    if (typeof input?.id !== 'string' || !input.id) refuse('id is required (e.g. "fps-low")');
    if (input.value === undefined) refuse('value is required');
    const who = byOf(input.by);
    const read = readBody(db, gameId), { base } = read;
    refuseWhole(read, []);
    if (read.stored.lost !== 'all' && read.stored.lost.includes('metrics')) refuse('the stored metrics can not be read. Write them again with setProduction metrics first', 409);
    const metrics = [...((base.metrics as TechMetric[] | undefined) ?? [])];
    const i = metrics.findIndex((m) => m.id === input.id);
    const cur = i >= 0 ? metrics[i] : undefined;
    if (!cur && (!input.label || !input.kind)) refuse(`a new indicator needs label and kind (one of stack, perf, size, quality)`);
    const history = cur ? [...(cur.history ?? [])] : [];
    if (cur && typeof cur.value === 'number') history.push({ at: cur.at, value: cur.value });
    const pick = <K extends keyof MetricInput>(k: K) => (input[k] !== undefined ? input[k] : cur?.[k as keyof TechMetric]);
    const next = Object.fromEntries(Object.entries({
      id: input.id, label: pick('label'), kind: pick('kind'), value: input.value, unit: pick('unit'), target: pick('target'),
      better: pick('better'), device: pick('device'), note: pick('note'), at: input.at ?? at,
      history: history.length ? history.slice(-METRIC_HISTORY_MAX) : undefined,
    }).filter(([, v]) => v !== undefined)) as TechMetric;
    if (i >= 0) metrics[i] = next; else metrics.push(next);
    storeBody(db, gameId, validated(read, { ...base, metrics }, ['metrics']).json, who, at);
    const met = metricMet(next);
    const was = cur ? metricMet(cur) : undefined;
    if (cur && met === was) return { value: { id: next.id, met }, changed: true };
    const value = `${next.value}${next.unit && typeof next.value === 'number' ? ` ${next.unit}` : ''}`;
    // Words in place of a number neither meet a target nor miss it.
    const said = met === undefined ? 'can not be held against its target now' : `${met ? 'meets' : 'misses'} its target`;
    const what = !cur ? `Indicator recorded: ${next.label} ${value}` : `${next.label} ${said}: ${value}`;
    const historyId = appendHistory(db, gameId, at, { who, kind: 'production-set', what });
    return { value: { id: next.id, met, historyId }, changed: true };
  });
}
