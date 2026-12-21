/**
 * The first page families' indexes without building a page (`eager(..., names)`): the same records, keys and rows
 * their builders mint (`character.ts`, `zone.ts`, `arms.ts`, `questmap.ts`), from rows and ids alone. A page built here
 * and not there (or the other way round) would be a dead or missing link, so
 * `src/__tests__/lib/floor/read/perf-index.test.ts` holds each list equal to its builder's.
 */
import { rowId } from '../derive';
import type { FloorGame } from '../game';
import { combatTables } from '../sources';
import { questDocs } from './quest';
import { catalogEntities, gameCatalogs, obj, str } from './catalog';
import type { L2Ctx } from './entry';
import type { L2IndexEntry } from './family';

const entry = (kind: L2IndexEntry['kind'], node: string, id: string, name?: string, key = id): L2IndexEntry => ({ kind, key, from: { node, id }, ...(name ? { name } : {}) });
const inventory = (game: FloorGame, kind: string) => (game.snapshot?.production?.inventory ?? []).filter((g) => g.kind === kind);
const rows = (game: FloorGame, kind: string, as: L2IndexEntry['kind']) => inventory(game, kind).flatMap((g) => g.items.map((it, i) => entry(as, g.id, rowId.inventory(g.id, i), it.name)));

export function characterNames({ game }: L2Ctx): L2IndexEntry[] {
  const out = (game.snapshot?.production?.characters ?? []).map((c) => entry('character', 'characters', c.id, c.name));
  const taken = new Set(out.map((e) => e.key));
  const cats = gameCatalogs(game);
  for (const cat of ['characters', 'bestiary']) {
    if (!cats.has(cat)) continue;
    for (const e of catalogEntities(cat)) {
      const key = taken.has(e.id) ? `${cat}/${e.id}` : e.id;
      taken.add(key);
      out.push(entry('character', cat, e.id, e.name, key));
    }
  }
  return out;
}

export function zoneNames({ game }: L2Ctx): L2IndexEntry[] {
  return [...rows(game, 'environments', 'zone'), ...(gameCatalogs(game).has('zone-map') ? catalogEntities('zone-map').map((e) => entry('zone', 'zone-map', e.id, e.name)) : [])];
}

export function questmapNames({ game }: L2Ctx): L2IndexEntry[] {
  return [
    ...(game.snapshot?.production?.acts ?? []).map((a) => entry('questmap', 'acts', rowId.act(a.id), a.label)),
    // A game with its own quest packages does not open the shared catalog's quests (as in `questmapPages`).
    ...(gameCatalogs(game).has('quests') && !questDocs(game).length ? catalogEntities('quests').map((e) => entry('questmap', 'quests', e.id, e.name)) : []),
  ];
}

export function armsNames({ game }: L2Ctx): L2IndexEntry[] {
  const out = rows(game, 'weapons', 'weapon');
  // Abilities belong to a game with a status (its L1 room), as in `armsPages`.
  const lab = game.snapshot ? combatTables(game) : undefined;
  for (const [prefix, table] of [['power', lab?.tables.powers], ['melee', lab?.tables.melee]] as const) {
    for (const r of table ?? []) if (r.values.id !== undefined) out.push(entry('ability', 'abilities', `${prefix}:${String(r.values.id)}`));
  }
  const cats = gameCatalogs(game);
  if (cats.has('items')) out.push(...catalogEntities('items').filter((e) => str((obj(e.data) ?? {}).type) === 'Weapon').map((e) => entry('weapon', 'items', e.id, e.name)));
  if (cats.has('spellbook')) out.push(...catalogEntities('spellbook').map((e) => entry('spell', 'spellbook', e.id, e.name)));
  return out;
}
