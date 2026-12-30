import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { affects } from '@/lib/game-net/affects';
import { taskBrief } from '@/lib/game-net/answers';
import { NODE_KINDS, nodeId } from '@/lib/game-net/net';
import { gameNet, lookedAt, type NetRead } from '@/lib/game-net/read';
import { stale } from '@/lib/game-net/stale';
import { getStatusDb } from '@/lib/game-status/statusDb';
import { RuleReadId } from '@/lib/game-status/ruleShape';

type Context = { params: Promise<{ gameId: string }> };
type Query = (query: URLSearchParams, read: NetRead, gameId: string) => Response;
const integer = (raw: string | null, fallback: number, min: number, max: number) => {
  const value = raw === null ? fallback : /^\d+$/.test(raw) ? Number(raw) : NaN;
  return value >= min && value <= max ? value : undefined;
};
const validId = (id: string) => id.startsWith('rule:series~') ? RuleReadId.safeParse(id.slice('rule:'.length)).success
  : !id.startsWith('/') && /^[\p{L}\p{N}:._/ -]{1,400}$/u.test(id) && !id.split('/').includes('..');

function route(answer: Query) {
  return async (req: NextRequest, ctx: Context) => {
    try {
      const { gameId } = await ctx.params;
      const game = gameNet(gameId);
      if (!game.ok) return apiError(game.error.error, game.error.status);
      return answer(req.nextUrl.searchParams, game.data, gameId);
    } catch (e) {
      return apiError(e instanceof Error ? e.message : 'Game net read failed', 500);
    }
  };
}

export const getAffects = route((query, { net, aliases }, gameId) => {
  const of = query.getAll('of').map((id) => nodeId(id.trim()));
  const depth = integer(query.get('depth'), 3, 1, 6);
  if (!of.length || of.some((id) => !validId(id)) || depth === undefined) return apiError('Supply of and a depth from 1 to 6', 400);
  return apiSuccess({ gameId, of, ...affects(net, of.map((id) => aliases.get(id) ?? id), { depth }) });
});

export const getNode = route((query, { net, doors, aliases }, gameId) => {
  const asked = query.getAll('id').map((id) => nodeId(id.trim()));
  if (!asked.length || asked.some((id) => !validId(id))) return apiError('Supply a node id', 400);
  const ids = asked.map((id) => aliases.get(id) ?? id);
  const nodes = new Map(net.nodes.map((n) => [n.id, n]));
  if (ids.some((id) => !nodes.has(id))) return apiError('Unknown node', 404);
  const described = (key: string) => ({ node: nodes.get(key), href: doors.get(key) });
  const describeNode = (id: string) => ({
    ...described(id),
    standsOn: net.edges.filter((e) => e.from === id).map((e) => ({ ...e, ...described(e.to) })),
    standsOnIt: net.edges.filter((e) => e.to === id).map((e) => ({ ...e, ...described(e.from) })),
    lost: net.lost.filter((e) => e.from === id),
  });
  return apiSuccess(ids.length === 1 ? { gameId, ...describeNode(ids[0]) } : { gameId, nodes: ids.map(describeNode) });
});

export const getStale = route((query, { net, doors }, gameId) => {
  const kind = query.get('kind');
  const limit = integer(query.get('limit'), 200, 1, 2000);
  const offset = integer(query.get('offset'), 0, 0, Number.MAX_SAFE_INTEGER);
  if ((kind !== null && !NODE_KINDS.some((value) => value === kind)) || limit === undefined || offset === undefined) return apiError('Invalid kind, limit or offset', 400);
  const looked = lookedAt({ db: getStatusDb(), id: gameId });
  const result = stale(net, looked);
  const nodes = new Map(net.nodes.map((n) => [n.id, n]));
  const filtered = result.stale.filter((r) => !kind || nodes.get(r.node)?.kind === kind);
  const details = (id: string) => ({ name: nodes.get(id)?.name ?? id, href: doors.get(id) });
  return apiSuccess({ gameId, notKnown: result.notKnown, more: Math.max(0, filtered.length - offset - limit),
    stale: filtered.slice(offset, offset + limit).map((r) => ({ ...r, ...details(r.node), because: r.because.map((cause) => ({ ...cause, ...details(cause.node) })) })) });
});

export const getBrief = route((query, read, gameId) => {
  const task = query.get('task')?.trim();
  const about = query.getAll('about').map((id) => nodeId(id.trim()));
  const budget = integer(query.get('tokens'), 4000, 500, 20000);
  if (!task || task.length > 20000 || budget === undefined || about.some((id) => !validId(id))) return apiError('Supply a task, valid node ids and a budget from 500 to 20000', 400);
  const db = getStatusDb();
  return apiSuccess(taskBrief(gameId, read, lookedAt({ db, id: gameId }), task, about.map((id) => read.aliases.get(id) ?? id), budget, db));
});
