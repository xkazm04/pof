/** Server-only. The design as the studies read it: the game net, the records whole, and the history. */
import type { FloorGameOpts } from '@/lib/floor/read/game';
import { gameNet } from '@/lib/game-net/read';
import { wireDimension } from '@/lib/game-status/proof';
import { listCollections } from '@/lib/game-status/records';
import { getStatusDb } from '@/lib/game-status/statusDb';
import type { StudyLine, StudyWorld } from './world';

const HISTORY_MAX = 5000;
interface Row { at: string; who: string; kind: string; dimension: string | null; from_val: string | null; to_val: string | null; what: string }

export function studyWorld(gameId: string, opts?: FloorGameOpts & { now?: Date }) {
  const read = gameNet(gameId, opts);
  if (!read.ok) return read;
  const { net, records, doors, title } = read.data, db = opts?.db ?? getStatusDb();
  const lines = db.prepare('SELECT at, who, kind, dimension, from_val, to_val, what FROM gs_history WHERE game_id = ? ORDER BY id DESC LIMIT ?').all(gameId, HISTORY_MAX) as Row[];
  const world: StudyWorld = {
    game: gameId, title, now: (opts?.now ?? new Date()).toISOString(),
    nodes: net.nodes.map((n) => ({ ...n, ...(doors.has(n.id) ? { href: doors.get(n.id) } : {}) })), edges: net.edges, lost: net.lost,
    collections: listCollections(db, gameId).map(({ id, label, one, about }) => ({ id, label, ...(one ? { one } : {}), ...(about ? { about } : {}) })),
    records: [...records].map(([node, { record: r, collection }]) => ({
      id: r.id, node, collection: collection.id, name: r.name, tags: r.tags ?? [], data: r.data ?? {},
      ...(r.category ? { category: r.category } : {}), ...(r.summary ? { summary: r.summary } : {}),
      parts: Object.fromEntries(Object.entries(r.parts ?? {}).map(([id, p]) => [id, { state: p.state, ...(p.note ? { note: p.note } : {}) }])),
      createdAt: r.createdAt, updatedAt: r.updatedAt, by: r.by, ...(doors.has(node) ? { href: doors.get(node) } : {}), ...(r.unreadable ? { unreadable: true as const } : {}),
    })),
    history: lines.map((l): StudyLine => ({
      at: l.at, who: l.who, kind: l.kind, what: l.what, ...(l.dimension ? { about: `decision:${wireDimension(l.dimension)}` } : {}),
      ...(l.from_val ? { from: l.from_val } : {}), ...(l.to_val ? { to: l.to_val } : {}),
    })),
  };
  return { ok: true as const, data: world };
}
