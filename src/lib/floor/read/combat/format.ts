/**
 * The result files of a combat test Poof knows: `pof.combat/1` (any engine) and `gtai.ttk/1`. Pure: a file's text in, one grid
 * per way of measuring out, or the reason it can not be taken in words an agent can act on. Three things stay apart: a number
 * of seconds, `alive` (the time ran out) and `null` (nobody measured the pair).
 */
import { PAIR_MARK } from '@/lib/floor/combat/room';
import type { CombatValue } from '@/lib/floor/model/combat';
import type { Result } from '@/types/result';

export const COMBAT_FORMATS = ['pof.combat/1', 'gtai.ttk/1'] as const;
export const COMBAT_SIDE_MAX = 200;
export const COMBAT_VIEWS_MAX = 4;
export const COMBAT_FILE_MAX_BYTES = 8_000_000;

export interface RawSide { id: string; name?: string; record?: string }
export interface RawCombat {
  format: (typeof COMBAT_FORMATS)[number];
  /** As the file says it: a day or an instant. */
  ranAt?: string;
  limit: number | null;
  middle: 'median' | 'mean' | null;
  runs: { least: number; most: number } | null;
  weapons: RawSide[];
  enemies: RawSide[];
  views: { id: string; label: string; rows: CombatValue[][] }[];
  notes: string[];
}

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

class Refused extends Error {}
const no = (why: string): never => { throw new Refused(why); };

const VIEW_WORDS: Readonly<Record<string, string>> = { front: 'From the front', rear: 'From behind', back: 'From behind', behind: 'From behind', side: 'From the side' };
const viewLabel = (id: string): string => VIEW_WORDS[id.toLowerCase()] ?? `From: ${id.replace(/[_-]+/g, ' ')}`;

function sideId(v: unknown, where: string): string {
  const id = text(v) ?? no(`${where} needs an id`);
  return id.includes(PAIR_MARK) ? no(`${where}: the id "${id}" holds "${PAIR_MARK}", which Poof keeps for addresses; use another mark`) : id;
}

function sides(v: unknown, what: 'weapons' | 'enemies'): RawSide[] {
  if (!Array.isArray(v) || !v.length) return no(`"${what}" must be a list with at least one { id }`);
  if (v.length > COMBAT_SIDE_MAX) return no(`${v.length} ${what}: a test holds at most ${COMBAT_SIDE_MAX}; split it into several files`);
  const seen = new Set<string>();
  return v.map((x, i) => {
    if (!isRec(x)) return no(`${what}.${i} must be an object with an id`);
    const id = sideId(x.id, `${what}.${i}`), name = text(x.name), record = text(x.record);
    if (seen.has(id)) return no(`"${what}" names "${id}" twice`);
    seen.add(id);
    if (record && !/^[^/]+\/.+$/.test(record)) return no(`${what}.${i}.record must be "<collection>/<id>"`);
    return { id, ...(name ? { name } : {}), ...(record ? { record } : {}) };
  });
}

const grid = (w: number, e: number): CombatValue[][] => Array.from({ length: w }, () => Array<CombatValue>(e).fill(null));

/** `null` in the file means the enemy was still alive; a pair that is left out was not measured. */
function seconds(row: Rec, key: string, where: string): number | 'alive' {
  const v = row[key];
  if (v === null) return 'alive';
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  return no(`${where}.${key} must be seconds (0 or more), or null when the enemy was still alive; leave the pair out when it was not measured`);
}

function runCounter() {
  let least = Infinity, most = 0;
  return {
    add(v: unknown, where: string) {
      if (v === undefined) return;
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) no(`${where} must be a whole number of runs, 1 or more`);
      least = Math.min(least, v as number); most = Math.max(most, v as number);
    },
    all: () => (most ? { least, most } : null),
  };
}

function ranAtOf(v: unknown): string | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(v) && !Number.isNaN(Date.parse(v))) return v;
  return no('"ranAt" must be a day (2026-12-01) or a time (2026-12-01T20:00:00Z)');
}

function limitOf(v: unknown, name: string): number | null {
  if (v === undefined || v === null) return null;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : no(`"${name}" must be seconds above 0`);
}

function pofCombat(doc: Rec): RawCombat {
  const weapons = sides(doc.weapons, 'weapons'), enemies = sides(doc.enemies, 'enemies');
  const wi = new Map(weapons.map((s, i) => [s.id, i])), ei = new Map(enemies.map((s, i) => [s.id, i]));
  const cells = Array.isArray(doc.cells) && doc.cells.length ? doc.cells : no('"cells" must be a list with at least one { weapon, enemy, seconds }');
  if (cells.length > weapons.length * enemies.length * COMBAT_VIEWS_MAX) no('"cells" holds more entries than there are pairs');
  if (doc.middle !== undefined && doc.middle !== 'median' && doc.middle !== 'mean') no('"middle" must be "median" or "mean"');
  const views = new Map<string, CombatValue[][]>(), seen = new Set<string>(), runs = runCounter();
  let named = 0;
  cells.forEach((c, i) => {
    const where = `cells.${i}`;
    if (!isRec(c)) return no(`${where} must be { weapon, enemy, seconds }`);
    const w = wi.get(String(c.weapon)), e = ei.get(String(c.enemy)), from = text(c.from);
    if (w === undefined) return no(`${where}.weapon "${String(c.weapon)}" is not in "weapons"`);
    if (e === undefined) return no(`${where}.enemy "${String(c.enemy)}" is not in "enemies"`);
    if (from) named++;
    const view = from ?? 'all', key = JSON.stringify([view, w, e]);
    if (seen.has(key)) return no(`${where}: "${String(c.weapon)}" against "${String(c.enemy)}"${from ? ` from ${from}` : ''} is given twice`);
    seen.add(key);
    let rows = views.get(view);
    if (!rows) {
      if (views.size >= COMBAT_VIEWS_MAX) return no(`at most ${COMBAT_VIEWS_MAX} different "from" values`);
      views.set(view, (rows = grid(weapons.length, enemies.length)));
    }
    rows[w][e] = seconds(c, 'seconds', where);
    runs.add(c.runs, `${where}.runs`);
  });
  if (named && named !== cells.length) no('give "from" on every cell or on none');
  const ranAt = ranAtOf(doc.ranAt);
  return {
    format: 'pof.combat/1', ...(ranAt ? { ranAt } : {}), limit: limitOf(doc.limitSeconds, 'limitSeconds'), middle: (doc.middle as 'median' | 'mean' | undefined) ?? null,
    runs: runs.all(), weapons, enemies, views: [...views].map(([id, rows]) => ({ id, label: named ? viewLabel(id) : 'Every fight', rows })), notes: [],
  };
}

/** `rows` of weapon, enemy (`kind`), side (`face`) and the middle time; `rows_off` is the same test with a rule switched off. */
function gtaiTtk(doc: Rec): RawCombat {
  const list = Array.isArray(doc.rows) && doc.rows.length ? doc.rows : no('"rows" must be a list with at least one row');
  const rows = list.map((r, i) => (isRec(r) && text(r.weapon) && text(r.kind) && text(r.face) ? r : no(`rows.${i} needs weapon, kind and face`)));
  const ids = (key: string, what: 'weapons' | 'enemies') => sides([...new Set(rows.map((r) => String(r[key])))].map((id) => ({ id })), what);
  const weapons = ids('weapon', 'weapons'), enemies = ids('kind', 'enemies'), faces = [...new Set(rows.map((r) => String(r.face)))];
  if (faces.length > COMBAT_VIEWS_MAX) no(`at most ${COMBAT_VIEWS_MAX} different "face" values`);
  const wi = new Map(weapons.map((s, i) => [s.id, i])), ei = new Map(enemies.map((s, i) => [s.id, i]));
  const views = faces.map((id) => ({ id, label: viewLabel(id), rows: grid(weapons.length, enemies.length) }));
  const seen = new Set<string>(), runs = runCounter();
  rows.forEach((r, i) => {
    const w = wi.get(String(r.weapon))!, e = ei.get(String(r.kind))!, v = faces.indexOf(String(r.face)), key = `${v}.${w}.${e}`;
    if (seen.has(key)) no(`rows.${i}: "${String(r.weapon)}" against "${String(r.kind)}" from the ${String(r.face)} is given twice`);
    seen.add(key);
    if (r.n === 0 || r.median_s === undefined) return;
    views[v].rows[w][e] = seconds(r, 'median_s', `rows.${i}`);
    runs.add(r.n, `rows.${i}.n`);
  });
  const ranAt = ranAtOf(doc.ranAt);
  return {
    format: 'gtai.ttk/1', ...(ranAt ? { ranAt } : {}), limit: limitOf(doc.limit_s, 'limit_s'), middle: 'median', runs: runs.all(), weapons, enemies, views,
    notes: Array.isArray(doc.rows_off) && doc.rows_off.length ? ['The file also holds the same test with a rule of the game switched off. That part is left out.'] : [],
  };
}

export function parseCombat(source: string): Result<RawCombat, string> {
  let doc: unknown;
  try { doc = JSON.parse(source.replace(/^\uFEFF/, '')); } catch (e) {
    return { ok: false, error: `it is not JSON (${e instanceof Error ? e.message : 'parse failed'})` };
  }
  const format = isRec(doc) ? text(doc.format) ?? text(doc.schema) : undefined;
  try {
    if (isRec(doc) && format === 'pof.combat/1') return { ok: true, data: pofCombat(doc) };
    if (isRec(doc) && format === 'gtai.ttk/1') return { ok: true, data: gtaiTtk(doc) };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.message };
    throw e;
  }
  return { ok: false, error: `it is in no format Poof knows: put "format": "pof.combat/1" in it (poof_status_guide { topic: "combat" } shows one)` };
}
