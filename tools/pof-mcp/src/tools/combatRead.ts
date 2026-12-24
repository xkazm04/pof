/**
 * The Combat lab read back bounded (`poof_status_get { part: "combat" }`): each test's counts, date, what may be old and what
 * it did not measure; with `id` one weapon's or enemy's row. Never the whole grid.
 */
type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v !== null && typeof v === 'object' && !Array.isArray(v);
const rows = (v: unknown): Rec[] => (Array.isArray(v) ? v.filter(isObj) : []);

/** The most ids, names or notes of one list. */
export const COMBAT_SHOWN = 40;

const some = <T>(all: T[]) => (all.length > COMBAT_SHOWN ? { shown: all.slice(0, COMBAT_SHOWN), more: all.length - COMBAT_SHOWN } : all);
const list = (v: unknown) => some(Array.isArray(v) ? v : []);
/** A number is seconds; the two other things a pair can be are said in words. */
const said = (v: unknown): number | string => (typeof v === 'number' ? v : v === 'alive' ? 'still alive' : 'not measured');
const views = (r: Rec): { label: unknown; grid: unknown[][] }[] => rows(r.views).map((v) => ({ label: v.label, grid: Array.isArray(v.rows) ? (v.rows as unknown[][]) : [] }));

const head = (r: Rec): Rec => ({
  id: r.id, title: r.title, file: r.file, ranAt: r.ranAt, limitSeconds: r.limit, mayBeOld: r.older, ...(r.note ? { note: r.note } : {}),
});

function summary(r: Rec): Rec {
  const unmeasured = isObj(r.unmeasured) ? r.unmeasured : {};
  return {
    ...head(r),
    weapons: some(rows(r.weapons).map((s) => s.id)), enemies: some(rows(r.enemies).map((s) => s.id)),
    grids: views(r).map((v) => {
      const cells = v.grid.flat();
      return { from: v.label, measured: cells.filter((c) => typeof c === 'number').length, stillAlive: cells.filter((c) => c === 'alive').length, notMeasured: cells.filter((c) => c === null).length };
    }),
    notInTheTest: { weapons: list(unmeasured.weapons), enemies: list(unmeasured.enemies) },
  };
}

/** One row of every grid of one test, for the weapon or the enemy with this id. */
function rowOf(r: Rec, kind: 'weapon' | 'enemy', i: number): Rec {
  const other = rows(kind === 'weapon' ? r.enemies : r.weapons);
  return {
    ...head(r), [kind]: rows(kind === 'weapon' ? r.weapons : r.enemies)[i].name,
    grids: views(r).map((v) => ({
      from: v.label,
      seconds: Object.fromEntries(other.map((s, j) => [String(s.id), said(kind === 'weapon' ? v.grid[i]?.[j] : v.grid[j]?.[i])])),
    })),
  };
}

export function combatRead(combat: unknown, gameId: string, args: { id?: string }): Rec {
  const base = { gameId, part: 'combat' };
  if (!isObj(combat)) return { ...base, note: 'This game has no combat test and no test arena. poof_status_guide { topic: "combat" } says how to record one.' };
  const results = rows(combat.results);
  if (args.id === undefined) {
    return {
      ...base, tests: results.map(summary),
      otherRuns: some(rows(combat.sessions).map((s) => s.title)), arena: some(rows(combat.arena).map((s) => s.name)), notes: list(combat.notes),
      note: 'Pass id for one weapon or enemy. The first test is the newest.',
    };
  }
  const found: Rec[] = [], also: unknown[] = [];
  for (const kind of ['weapon', 'enemy'] as const) {
    // The newest test that has it; older ones are named.
    for (const r of results) {
      const i = rows(kind === 'weapon' ? r.weapons : r.enemies).findIndex((s) => s.id === args.id);
      if (i < 0) continue;
      if (found.some((f) => kind in f)) also.push(r.id);
      else found.push(rowOf(r, kind, i));
    }
  }
  if (!found.length) throw new Error(`no weapon or enemy "${args.id}" in a combat test of this game. Read part combat without id for the ids.`);
  return { ...base, rows: found, ...(also.length ? { alsoInTests: [...new Set(also)] } : {}) };
}
