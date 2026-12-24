/**
 * Server-only: the weapons and enemies Poof knows of a game, as their own pages have them: inventory weapons, the combat
 * tables of a game whose files Poof reads, and the records of the game's weapon and enemy collections.
 */
import { builtInGame } from '@/lib/games/registry';
import type { CombatSide } from '@/lib/floor/model/combat';
import { rowId } from '../derive';
import { perRead, type FloorGame } from '../game';
import { obj } from '../l2/catalog';
import { titleOf } from '../l2/entry';
import { enemyTables } from '../l2/enemyTables';
import { enemyName } from '../l2/enemyWords';
import { ownKey, ownRecords, ownRooms } from '../ownRecords';
import { combatTables } from '../sources';
import type { RawSide } from './format';

export type SideKind = 'weapons' | 'enemies';

export interface Known {
  key: string;
  /** What an id or name of a test is compared with. */
  match: string[];
  name: string;
  /** 1: the game's own tables and inventory. 2: recorded collections. */
  tier: 1 | 2;
  /** The game has it now, so a test without it has a gap. */
  now: boolean;
  page?: CombatSide['page'];
  tell?: CombatSide['tell'];
  ref?: string;
  written?: { createdAt: string; updatedAt: string };
}

/** "Gloria (nail gun)" -> `gloria`: the rule the weapon pages match their table row by. */
export const plainKey = (name: string): string => name.toLowerCase().replace(/\(.*\)/, '').trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

const COLLECTIONS: Readonly<Record<SideKind, RegExp>> = { weapons: /weapon|^arms$|^items$/i, enemies: /enem|foe|monster|creature|^bestiary$/i };

/** The game id whose combat tables this game reads. */
export function labOf(game: FloorGame) {
  for (const id of game.dataIds) {
    const cfg = builtInGame(id)?.combatLab;
    if (cfg) return { id, cfg };
  }
  return undefined;
}

const tellOf = (room: string, id: string, name: string) => ({ tell: { room, id, name } });

function tableWeapons(game: FloorGame): Known[] {
  const out: Known[] = [];
  const lab = labOf(game) ? combatTables(game)?.tables : undefined;
  const table = (lab?.weapons ?? []).map((r) => r.values).filter((v) => v.id !== undefined);
  const enabled = new Set(table.filter((v) => v.enabled !== false).map((v) => String(v.id)));
  const held = Object.keys(obj(lab ? enemyTables(game)?.sibling('melee_weapons')?.weapons : undefined) ?? {});
  // Where the tables say what the game has, an inventory line they do not hold is no gap of the test.
  const has = lab ? new Set([...enabled, ...held]) : undefined;
  for (const g of (game.snapshot?.production?.inventory ?? []).filter((x) => x.kind === 'weapons')) {
    g.items.forEach((it, i) => {
      const key = rowId.inventory(g.id, i), m = plainKey(it.name);
      out.push({ key: m, match: [m], name: it.name, tier: 1, now: has?.has(m) ?? true, page: { room: g.id, kind: 'weapon', key }, ...tellOf(g.id, key, it.name) });
    });
  }
  const listed = new Set(out.map((k) => k.key));
  const moves = new Set((lab?.melee ?? []).map((r) => String(r.values.id)));
  for (const id of new Set([...enabled, ...held])) {
    if (listed.has(id)) continue;
    out.push({ key: id, match: [id], name: titleOf(id), tier: 1, now: true });
  }
  // A close-combat move has a page of its own; it is not a weapon the test could be missing.
  for (const id of moves) {
    const key = `melee:${id}`;
    if (game.snapshot && !listed.has(id)) out.push({ key, match: [id], name: titleOf(id), tier: 1, now: false, page: { room: 'abilities', kind: 'ability', key }, ...tellOf('abilities', key, titleOf(id)) });
  }
  return out;
}

function tableEnemies(game: FloorGame): Known[] {
  const rows = labOf(game) ? combatTables(game)?.tables.enemies ?? [] : [];
  return rows.filter((r) => r.values.id !== undefined).map((r) => {
    const id = String(r.values.id), name = enemyName(id);
    return { key: id, match: [plainKey(id), plainKey(name)], name, tier: 1, now: true, page: { room: 'enemies', kind: 'enemy', key: id }, ...tellOf('enemies', id, name) };
  });
}

function recorded(game: FloorGame, only?: (c: { id: string; label: string; one?: string }) => boolean): Known[] {
  return ownRooms(game).filter(({ collection: c }) => !only || only(c)).flatMap(({ room, collection: c }) => ownRecords(game, c.id).map((r): Known => ({
    key: `${c.id}/${r.id}`, match: [plainKey(r.id), plainKey(r.name)], name: r.name, tier: 2, now: true, ref: `${c.id}/${r.id}`,
    page: { room, kind: 'pipeline', key: ownKey(c.id, r.id) }, ...tellOf(room, r.id, r.name), written: { createdAt: r.createdAt, updatedAt: r.updatedAt },
  })));
}

export const known = (game: FloorGame, kind: SideKind): Known[] => perRead(game, `combat-known:${kind}`, () => {
  const tables = kind === 'weapons' ? tableWeapons(game) : tableEnemies(game);
  const rx = COLLECTIONS[kind];
  const records = recorded(game, (c) => rx.test(c.id) || rx.test(c.label) || rx.test(c.one ?? ''));
  // A game whose tables say what it has is measured against them; the records do not add a second list.
  return tables.length ? [...tables, ...records.map((r) => ({ ...r, now: false }))] : records;
});

/** By id and name, the table of who is found by one spelling; built once a read. */
function lookup(game: FloorGame, kind: SideKind): Map<string, Known[]> {
  return perRead(game, `combat-lookup:${kind}`, () => {
    const by = new Map<string, Known[]>();
    for (const k of known(game, kind)) for (const m of new Set(k.match)) by.set(m, [...(by.get(m) ?? []), k]);
    return by;
  });
}

const allRecords = (game: FloorGame) => perRead(game, 'combat-records', () => new Map(recorded(game).map((k) => [k.ref!, k])));

/** The named record; else the one weapon or enemy whose id or name fits, when exactly one does. */
export function match(game: FloorGame, kind: SideKind, raw: RawSide): Known | undefined {
  const named = raw.record ? allRecords(game).get(raw.record) : undefined;
  if (named) return named;
  const by = lookup(game, kind);
  const fits = [...new Set([raw.id, raw.name].filter((x): x is string => !!x).flatMap((x) => by.get(plainKey(x)) ?? []))];
  const first = fits.filter((k) => k.tier === 1);
  const pool = first.length ? first : fits;
  return pool.length === 1 ? pool[0] : undefined;
}
