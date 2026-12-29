import { order } from '@/lib/game-net/net';
import { StudyAsk, type StudyLine, type StudyWorld } from '@/lib/studies/world';

export type ChangeHow = 'added' | 'changed' | 'decided' | 'removed' | 'other';
export interface Change { how: ChangeHow; name: string; at: string; who: string; says: string; node?: string; href?: string; from?: string; to?: string }
export interface ChangeGroup { id: string; title: string; changes: Change[] }
export interface Touched { node: string; name: string; href?: string; because: { node: string; name: string; why: string }[] }
export interface Since { from: string; to: string; counts: Record<ChangeHow, number>; groups: ChangeGroup[]; who: { who: string; count: number }[]; touched: Touched[] }

const dayMs = 86_400_000;
const day = /^\d{4}-\d{2}-\d{2}$/;
const moment = /^(\d{4}-\d{2}-\d{2})[T ](?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/i;

function realDay(value: string) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

function time(value: string) {
  // SQLite writes UTC with a space and no zone.
  const utc = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(value) ? value.replace(' ', 'T') + 'Z' : value;
  const date = moment.exec(utc)?.[1] ?? utc;
  const ms = realDay(date) ? Date.parse(utc) : NaN;
  return Number.isFinite(ms) ? ms : -Infinity;
}

export function dayOf(asked: string | null, now: string): string {
  const value = asked ?? '7d', end = time(now);
  const days = /^(\d+)d$/.exec(value);
  const count = Number(days?.[1]);
  const start = count >= 1 && count <= 3650 ? end - count * dayMs
    : day.test(value) || moment.test(value) ? time(value) : -Infinity;
  if (!Number.isFinite(start) || start > end) {
    throw new StudyAsk('Choose a day (2026-12-24), a moment with a time zone (2026-12-24T12:00:00Z), or 1 to 3650 days ago (7d), at or before now.');
  }
  return new Date(start).toISOString();
}

export function changesSince(world: StudyWorld, from: string): Since {
  return answerSince(world, from, null);
}

export function answerSince(world: StudyWorld, from: string, person: string | null): Since {
  const cutoff = time(from), end = time(world.now);
  const within = (ms: number) => Number.isFinite(ms) && ms >= cutoff && ms <= end;
  const nodes = new Map(world.nodes.map((node) => [node.id, node]));
  const group = (id: string, title: string): ChangeGroup => ({ id, title, changes: [] });
  const decisions = group('decisions', 'Decisions');
  const collections = new Map(world.collections.map(({ id, label }) => [id, group(id, label)]));
  const removed = group('removed', 'Taken out'), other = group('other', 'Also');

  for (const record of world.records) {
    const added = within(time(record.createdAt));
    if (!added && !within(time(record.updatedAt))) continue;
    const { collection, name, node, by: who } = record;
    const href = record.href ?? nodes.get(node)?.href;
    if (!collections.has(collection)) collections.set(collection, group(collection, collection));
    collections.get(collection)!.changes.push({
      how: added ? 'added' : 'changed', name, node, who, at: added ? record.createdAt : record.updatedAt,
      says: name + (added ? ' was added.' : ' was changed.'), ...(href ? { href } : {}),
    });
  }

  const lines = world.history.map((line) => ({ line, ms: time(line.at) }))
    .filter(({ ms }) => within(ms)).sort((a, b) => b.ms - a.ms);
  const decisionsById = new Map<string, { first: StudyLine; last: StudyLine }>();
  const others = new Set<string>();
  for (const { line } of lines) {
    const { about, at, who, kind, what } = line;
    if (about && (line.from !== undefined || line.to !== undefined)) {
      const decision = decisionsById.get(about);
      if (decision) decision.first = line;
      else decisionsById.set(about, { first: line, last: line });
    } else if (kind.endsWith('-removed')) {
      removed.changes.push({ how: 'removed', name: what, says: what, at, who });
    } else if (kind !== 'records-set') {
      const key = JSON.stringify([who, what]);
      if (others.has(key)) continue;
      others.add(key);
      other.changes.push({ how: 'other', name: what, says: what, at, who });
    }
  }

  for (const [node, { first, last }] of decisionsById) {
    const { from } = first, { to, at, who } = last;
    if (from === to) continue;
    const name = nodes.get(node)?.name ?? node.replace(/^decision:/, '');
    const href = nodes.get(node)?.href;
    decisions.changes.push({
      how: 'decided', name, node, at, who,
      says: name + ' went from ' + (from || 'unset') + ' to ' + (to || 'unset') + '.',
      ...(from !== undefined ? { from } : {}), ...(to !== undefined ? { to } : {}), ...(href ? { href } : {}),
    });
  }

  const counts: Since['counts'] = { added: 0, changed: 0, decided: 0, removed: 0, other: 0 };
  const people = new Map<string, number>();
  const targets = new Map<string, Change>();
  const groups = [decisions, ...collections.values(), removed, other].filter((section) => {
    section.changes = section.changes.filter((change) => {
      people.set(change.who, (people.get(change.who) ?? 0) + 1);
      if (person !== null && change.who !== person) return false;
      counts[change.how]++;
      if (change.node && (change.how === 'changed' || change.how === 'decided')) targets.set(change.node, change);
      return true;
    }).sort((a, b) => time(b.at) - time(a.at) || order(a.name, b.name));
    return section.changes.length > 0;
  });

  const affected = new Map<string, Map<string, Touched['because'][number]>>();
  for (const edge of world.edges) {
    if (edge.from === edge.to || edge.how === 'uses-file' || edge.how === 'speaks-of' || edge.how === 'governed-by') continue;
    const source = nodes.get(edge.from), target = targets.get(edge.to);
    if (!source?.at || !target || time(source.at) >= cutoff) continue;
    const reasons = affected.get(source.id) ?? new Map();
    if (!reasons.has(edge.to)) reasons.set(edge.to, { node: edge.to, name: target.name, why: edge.why });
    affected.set(source.id, reasons);
  }
  const touched = [...affected].map(([node, reasons]): Touched => {
    const { name, href } = nodes.get(node)!;
    return { node, name, ...(href ? { href } : {}), because: [...reasons.values()].sort((a, b) => order(a.name, b.name)) };
  }).sort((a, b) => b.because.length - a.because.length || order(a.name, b.name));
  const who = [...people].map(([who, count]) => ({ who, count })).sort((a, b) => b.count - a.count || order(a.who, b.who));
  return { from, to: world.now, counts, groups, who, touched };
}
