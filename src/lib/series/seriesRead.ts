import type Database from 'better-sqlite3';
import { gameNet } from '@/lib/game-net/read';
import { seriesRuleBreaks } from '@/lib/game-status/rules';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { carryOf } from '@/lib/series/carry';
import { listCanon, listStands } from '@/lib/series/seriesDb';
import type { CanonQuery, CanonRead, CanonRow, SeriesRead } from '@/lib/series/wire';
import type { Series } from '@/lib/series/seriesShape';

export const CANON_PAGE_SIZE = 200;

export function readSeriesCarry(db: Database.Database, series: Series) {
  const canon = listCanon(db, series.id);
  const stands = listStands(db, series.id);
  const known = new Set(series.parts.filter(({ game }) => resolveGame(game, { readOnly: true }).ok).map(({ game }) => game));
  const broken = new Map<string, Map<string, string>>();
  const nodes = new Map<string, Set<string>>();
  const gamesWithProof = new Set(stands.filter(({ state, node }) => state === 'kept' && node).map(({ game }) => game));
  for (const { game, place } of series.parts) {
    if (!known.has(game) || place === 'other') continue;
    broken.set(game, seriesRuleBreaks(db, game));
    if (gamesWithProof.has(game)) {
      const read = gameNet(game, { db });
      if (read.ok) {
        const ids = new Set(read.data.net.nodes.map(({ id }) => id));
        for (const [alias, target] of read.data.aliases) if (ids.has(target)) ids.add(alias);
        nodes.set(game, ids);
      }
    }
  }
  const parts = carryOf(series, canon, stands, {
    nodeThere: (game, node) => nodes.get(game)?.has(node) ?? false,
    broken: (game, entry) => broken.get(game)?.get(entry),
  });
  return { canon, known, parts };
}

export function readSeries(db: Database.Database, series: Series): SeriesRead {
  const { known, parts } = readSeriesCarry(db, series);
  return { ...series, parts: series.parts.map((part, index) => ({ ...part, known: known.has(part.game), counts: parts[index].counts })) };
}

export function readCanon(db: Database.Database, series: Series, query: CanonQuery = {}): CanonRead {
  const { canon, parts } = readSeriesCarry(db, series);
  const matching = new Set<string>();
  if (query.part || query.state) {
    for (const part of parts) {
      if (query.part && part.game !== query.part) continue;
      for (const { entry, state } of part.entries) {
        if (!query.state || state === query.state) matching.add(entry);
      }
    }
  }
  const filtered = canon.filter((entry) => {
    if (query.kind && entry.kind !== query.kind) return false;
    if (!query.part && !query.state) return true;
    return matching.has(entry.id) || (!query.state && entry.from.game === query.part);
  });
  const offset = query.offset ?? 0;
  const end = offset + CANON_PAGE_SIZE;
  const rows: CanonRow[] = filtered.slice(offset, end).map((entry) => ({ ...entry, carry: {} }));
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const { game, entries } of parts) {
    for (const entry of entries) {
      const row = byId.get(entry.entry);
      if (row) row.carry[game] = entry;
    }
  }
  return { entries: rows, total: filtered.length, offset, nextOffset: end < filtered.length ? end : null };
}
