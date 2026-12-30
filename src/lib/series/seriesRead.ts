import type Database from 'better-sqlite3';
import { gameNet } from '@/lib/game-net/read';
import { resolveNodeId } from '@/lib/game-net/net';
import { seriesRuleBreaks } from '@/lib/game-status/rules';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import { carryOf, holdsIn, type Stand } from '@/lib/series/carry';
import type { CanonEntry } from '@/lib/series/canonShape';
import { listCanon, listProposals, listStands } from '@/lib/series/seriesDb';
import type { CanonQuery, CanonRead, CanonRow, SeriesRead } from '@/lib/series/wire';
import type { Series } from '@/lib/series/seriesShape';

export const CANON_PAGE_SIZE = 200;

export function readProofNodes(db: Database.Database, game: string): (node: string) => 'present' | 'missing' | 'unreadable' {
  const read = gameNet(game, { db });
  if (!read.ok) return () => 'missing';
  const nodes = new Map(read.data.net.nodes.map(({ id, unreadable }) => [id, unreadable ? 'unreadable' : 'present'] as const));
  return (node) => nodes.get(resolveNodeId(node, read.data.aliases)) ?? 'missing';
}

export function readSeriesCarry(db: Database.Database, series: Series,
  canon: readonly CanonEntry[] = listCanon(db, series.id), stands: readonly Stand[] = listStands(db, series.id)) {
  const known = new Set(series.parts.filter(({ game }) => resolveGame(game, { readOnly: true }).ok).map(({ game }) => game));
  const broken = new Map<string, Map<string, string>>();
  const proofs = new Map<string, ReturnType<typeof readProofNodes>>();
  const gamesWithProof = new Set(stands.filter(({ node }) => node).map(({ game }) => game));
  for (const { game, place } of series.parts) {
    if (!known.has(game) || place === 'other') continue;
    broken.set(game, seriesRuleBreaks(db, game));
    if (gamesWithProof.has(game)) proofs.set(game, readProofNodes(db, game));
  }
  const parts = carryOf(series, canon, stands, {
    gameKnown: (game) => known.has(game),
    nodeThere: (game, node) => proofs.get(game)?.(node) === 'present',
    nodeUnreadable: (game, node) => proofs.get(game)?.(node) === 'unreadable',
    broken: (game, entry) => broken.get(game)?.get(entry),
  });
  return { canon, known, parts };
}

export function readSeries(db: Database.Database, series: Series): SeriesRead {
  const { known, parts } = readSeriesCarry(db, series);
  return { ...series, proposals: listProposals(db, series.id), parts: series.parts.map((part, index) => {
    const { counts, entries } = parts[index];
    const first = (state: 'against' | 'not said') => entries.filter((entry) => entry.state === state).slice(0, 2)
      .map(({ entry, says, what }) => ({ entry, says, what }));
    return { ...part, known: known.has(part.game), counts, summary: { against: first('against'), 'not said': first('not said') } };
  }) };
}

export function readCanon(db: Database.Database, series: Series, query: CanonQuery = {}): CanonRead {
  const order = new Map(series.parts.map(({ game }, index) => [game, index]));
  let filtered = listCanon(db, series.id, query.entry).filter((entry) => {
    if (query.kind && entry.kind !== query.kind) return false;
    if (!query.part) return true;
    const index = order.get(query.part);
    return index !== undefined && (holdsIn(entry, query.part, index, order, series.parts) || !query.state && entry.from.game === query.part);
  });
  const offset = query.offset ?? 0;
  const end = offset + CANON_PAGE_SIZE;
  const visible = query.state ? filtered : filtered.slice(offset, end);
  const { parts } = readSeriesCarry(db, series, visible, listStands(db, series.id, visible.map(({ id }) => id)));
  if (query.state) {
    const matching = new Set(parts.filter(({ game }) => !query.part || game === query.part)
      .flatMap(({ entries }) => entries.filter(({ state }) => state === query.state).map(({ entry }) => entry)));
    filtered = filtered.filter(({ id }) => matching.has(id));
  }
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
