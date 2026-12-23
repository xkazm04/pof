/**
 * The Enemies and Abilities rooms, from the game's combat tables. An enemy's coverage is the game's own enemy
 * register: the same checks its record page lists (`../l2/enemyChecks`), so the row and the page cannot
 * disagree. The columns group those checks; an enemy the register does not list is unknown, never done.
 */
import type { Facet, FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { finished } from '@/lib/floor/states';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { combatTables } from '../sources';
import { titleOf } from '../l2/entry';
import { enemyCoverage, type EnemyCheck } from '../l2/enemyChecks';
import { enemyTables } from '../l2/enemyTables';
import { enemyName, plainDoc, wordsOf } from '../l2/enemyWords';
import { F } from './snapshot';

const val = (v: unknown) => (typeof v === 'string' ? trunc(v, 600) : typeof v === 'number' || typeof v === 'boolean' ? v : undefined);
const words = (v: unknown): string | undefined => (typeof v === 'string' && v ? wordsOf(v) : undefined);

/** The register's checks by what they say about the enemy. A check no column names joins the last one. */
const COLUMNS: readonly (readonly [string, string, readonly string[]])[] = [
  ['data', 'Numbers', ['data', 'ttk_band']],
  ['moveset', 'Behaviour', ['behaviour', 'tells']],
  ['animations', 'Drawings', ['sheets', 'facings', 'feet_scale']],
  ['reactions', 'Reactions', ['hit_react', 'deaths_by_type', 'fatality', 'react_matrix']],
  ['audio', 'Audio', ['audio']],
  ['outline', 'Recognisable', ['silhouette', 'dots']],
];

/** A column's state: begun but with anything still open or unjudged is partial, as the page's own sum has it. */
function sum(states: readonly L1Coverage[]): L1Coverage {
  const whole = finished(states);
  if (whole) return whole;
  if (states.some((x) => x === 'done' || x === 'reported' || x === 'partial')) return 'partial';
  return states.includes('missing') ? 'missing' : 'unknown';
}

export function enemiesCollection(game: FloorGame, title = 'Enemies'): FloorL1 | null {
  const rows = combatTables(game)?.tables.enemies ?? [];
  if (!rows.length) return null;
  const reg = enemyTables(game)?.sibling('enemy_register');
  const checksOf = new Map(rows.map((r) => {
    const id = String(r.values.id ?? '');
    return [id, enemyCoverage(reg, id)?.checks ?? ([] as EnemyCheck[])];
  }));
  const steps = new Map<string, string>();
  for (const list of checksOf.values()) for (const c of list) steps.set(c.id, c.title);
  const known = new Set(COLUMNS.flatMap(([, , ids]) => ids));
  const strays = [...steps.keys()].filter((id) => !known.has(id));
  const columns = COLUMNS.map(([key, label, ids], i) => ({ key, label, ids: [...ids.filter((id) => steps.has(id)), ...(i === COLUMNS.length - 1 ? strays : [])] }));
  const titles = (ids: readonly string[]) => ids.map((id) => `"${steps.get(id)}"`).join(', ');
  const facets: Facet[] = steps.size ? [
    ...columns.filter((c) => c.ids.length).map((c) => F(c.key, c.label, `derived: the enemy register's checks ${titles(c.ids)}`, { group: 'owner', measured: true, derivedFrom: c.ids.map((id) => steps.get(id) ?? id) })),
    ...[...steps].map(([id, title]) => F(`step:${id}`, title, 'real: this check in the game\'s enemy register', { group: 'step', measured: true })),
  ] : [F('data', 'Numbers', 'real: a row in the game\'s enemies table', { measured: true })];
  return {
    gameId: game.id, node: 'enemies', title, real: true, kindHint: 'library',
    source: steps.size ? 'The game\'s own enemies table and its enemy register (one list of checks per enemy).' : 'The game\'s own enemies table.',
    rows: rows.map((r, i) => {
      const v = r.values;
      const id = String(v.id ?? `enemy-${i + 1}`);
      const checks = checksOf.get(String(v.id ?? '')) ?? [];
      const at = new Map<string, L1Coverage>(checks.map((c) => [c.id, c.state]));
      const why = new Map(checks.map((c) => [c.id, c.reason]));
      const coverage: Record<string, L1Coverage> = steps.size ? {} : { data: 'done' };
      const detail: Record<string, string> = {};
      for (const [sid] of steps) { coverage[`step:${sid}`] = at.get(sid) ?? 'unknown'; const n = why.get(sid); if (n) detail[`step:${sid}`] = n; }
      if (steps.size) for (const c of columns) if (c.ids.length) {
        coverage[c.key] = sum(c.ids.map((x) => at.get(x) ?? 'unknown'));
        detail[c.key] = c.ids.map((x) => `${steps.get(x)}: ${WORD[at.get(x) ?? 'unknown']}`).join('; ');
      }
      const doc = val(v.doc);
      return compact({
        id, name: enemyName(id), subtitle: trunc(plainDoc(typeof doc === 'string' ? doc : undefined), 4000), body: words(v.body), tier: val(v.tier), hp: val(v.hp),
        weapon: words(v.weapon), signature: words(v['signature.kind']), note: trunc(v.doc, 4000), coverage, ...(Object.keys(detail).length ? { detail } : {}),
      }) as Row;
    }),
    facets,
  };
}

const WORD: Readonly<Record<L1Coverage, string>> = { done: 'done', reported: 'reported done', partial: 'partial', missing: 'missing', unknown: 'unknown', 'n/a': 'not applicable' };

/** A table note as a sentence for a reader: names of fields and switches in brackets are dropped. */
const plain = (v: unknown): string | undefined => {
  const t = typeof v === 'string' ? v.replace(/\s*\([^)]*(?:\w_\w|--\w)[^)]*\)/g, '').trim() : '';
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : undefined;
};

export function abilitiesCollection(game: FloorGame, title = 'Abilities'): FloorL1 | null {
  const combat = combatTables(game);
  const pw = combat?.tables.powers ?? [];
  const ml = combat?.tables.melee ?? [];
  if (!combat || pw.length + ml.length === 0) return null;
  return {
    gameId: game.id, node: 'abilities', title, real: true, kindHint: 'library',
    source: 'The game\'s own tables of ghost powers and close-combat moves.',
    facets: [
      F('data', 'Numbers', 'real: a row in the game\'s powers or close-combat table', { measured: true }),
      F('barks', 'Spoken lines', 'derived: a power names the line spoken when it starts and the one when it ends; a close-combat move has none, so it does not apply', { measured: true }),
      F('animations', 'Animation', 'unknown: nobody records which abilities are animated', { measured: false }),
      F('vfx', 'VFX', 'unknown: nobody records which abilities have effects', { measured: false }),
    ],
    rows: [
      ...pw.map((r) => {
        const v = r.values;
        return compact({
          id: `power:${String(v.id)}`, name: titleOf(String(v.id)), subtitle: trunc(`Ghost power \u00B7 lasts ${v.duration_s} s, ready again after ${v.cooldown_s} s, costs ${v.madness_cost} madness`, 600),
          kind: 'power', cooldown: val(v.cooldown_s), duration: val(v.duration_s), madnessCost: val(v.madness_cost), interruptOn: val(v.interrupt_on),
          coverage: { data: 'done', barks: v.bark_on && v.bark_off ? 'done' : 'missing', animations: 'unknown', vfx: 'unknown' },
        }) as Row;
      }),
      ...ml.map((r) => {
        const v = r.values;
        return compact({
          id: `melee:${String(v.id)}`, name: titleOf(String(v.id)), subtitle: trunc(plain(v.doc) ?? `${words(v.group)} \u00B7 damage ${v.damage}`, 4000),
          kind: 'melee', group: val(v.group), damage: val(v.damage), reach: val(v.reach_m),
          coverage: { data: 'done', barks: 'n/a', animations: 'unknown', vfx: 'unknown' },
        }) as Row;
      }),
    ],
  };
}
