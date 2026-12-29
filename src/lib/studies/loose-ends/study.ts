import { StudyAsk, type Study } from '../world';
import { END_KINDS, looseEnds, type End, type EndKind, type LooseEnds } from './ends';

interface EndLink { node: string; name: string; href?: string }
export interface LooseEndsAnswer {
  counts: LooseEnds['counts'];
  ends: (Omit<End, 'others'> & EndLink & { others: EndLink[] })[];
  more: number;
}

function integer(query: URLSearchParams, name: string, fallback: number, min: number, max: number) {
  const raw = query.get(name);
  if (raw === null) return fallback;
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new StudyAsk(`${name} must be a whole number from ${min} to ${max}.`);
  }
  return value;
}

export const study: Study = (world, query): LooseEndsAnswer => {
  for (const key of query.keys()) {
    if (!['kind', 'limit', 'offset'].includes(key)) throw new StudyAsk(`Unknown loose ends option “${key}”.`);
    if (query.getAll(key).length > 1) throw new StudyAsk(`Give ${key} only once.`);
  }
  const kind = query.get('kind');
  if (kind !== null && !END_KINDS.includes(kind as EndKind)) {
    throw new StudyAsk('Choose missing, waiting, twice, empty or alone for kind.');
  }
  const limit = integer(query, 'limit', 100, 1, 500);
  const offset = integer(query, 'offset', 0, 0, Number.MAX_SAFE_INTEGER);
  const { counts, ends } = looseEnds(world);
  const selected = kind === null ? ends : ends.filter((end) => end.kind === kind);
  const nodes = new Map(world.nodes.map((node) => [node.id, node]));
  const links = (id: string) => {
    const href = nodes.get(id)?.href;
    return href ? { href } : {};
  };
  return {
    counts,
    ends: selected.slice(offset, offset + limit).map((end) => ({
      ...end,
      ...links(end.node),
      others: end.others.map((id) => ({ node: id, name: nodes.get(id)!.name, ...links(id) })),
    })),
    more: Math.max(0, selected.length - offset - limit),
  };
};
