/**
 * `poof_status_get`'s reads of one snapshot. The default is the turn read: what the owner did, what to do next
 * (`next.ts`), every decision by id with its state and a short answer, the claims that do not stand, open work and what
 * is unreadable. Nothing is cut without saying how to read the rest: `state` / `area` give decisions in full, `part`
 * gives the problems, the work runs or what the rooms draw.
 */
import { THOUGHT_ENDED, cut, decisionsOf, nextSteps } from './next.js';

export { THOUGHT_ENDED };

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const DECISION_STATES = ['open', 'asked', 'proposed', 'confirmed', 'locked', 'evidenced', 'blocked', 'na'] as const;
export const STATUS_PARTS = ['problems', 'work', 'rooms'] as const;
/** The longest answer the turn read carries per decision, and the longest line of an owner item. */
export const SHORT_ANSWER = 40;
const OWNER_SHOWN = 8;
const OWNER_LINE = 110;
const WORK_SHOWN = 8;

/** Ids by state: `open` and `na` as lists, the rest as `{ id: short answer }`. */
function decisionIndex(snap: Rec): Rec {
  const out: Record<string, string[] | Record<string, string>> = {};
  for (const [id, d] of decisionsOf(snap)) {
    const state = String(d.state ?? 'open');
    if (state === 'open' || state === 'na') ((out[state] ??= []) as string[]).push(id);
    else ((out[state] ??= {}) as Record<string, string>)[id] = cut(d.answer ?? d.proposal ?? '', SHORT_ANSWER);
  }
  return out;
}

/** Live thoughts only: id, title, state and the current part, never the items. */
function liveThoughts(t: unknown): Rec[] {
  return arr(t).filter(isObj).filter((x) => !(THOUGHT_ENDED as readonly unknown[]).includes(x.state)).map((x) => {
    const part = arr(x.parts).filter(isObj).find((p) => p.index === x.partIndex);
    return {
      id: x.id, kind: x.kind, title: x.title, state: x.state, ...(x.worker ? { worker: x.worker } : {}),
      part: part ? { index: part.index, id: part.id, title: part.title, state: part.state } : { index: x.partIndex },
      ...(x.reason ? { reason: x.reason } : {}),
    };
  });
}

const openWork = (snap: Rec) => arr(snap.work).filter(isObj).filter((w) => w.state === 'running' || w.state === 'paused' || w.state === 'planned');

/** What the turn read is told of the inbox: the phrased items, the raw clicks, or why it could not be read. */
export interface OwnerRead { items: { id: unknown; said: unknown }[]; clicks?: Rec[]; unread?: string }

export function turnRead(snapshot: unknown, gameId: string, owner: OwnerRead): Rec {
  const snap = isObj(snapshot) ? snapshot : {};
  const unproven = decisionsOf(snap).filter(([, d]) => arr(d.unproven).length)
    .map(([id, d]) => [id, `${cut(arr(d.unproven)[0], 120)}${arr(d.unproven).length > 1 ? ` (+${arr(d.unproven).length - 1} more: dimension)` : ''}`]);
  const work = openWork(snap);
  const thoughts = liveThoughts(snap.thoughts);
  const items = owner.items;
  return {
    gameId,
    asOf: snap.asOf,
    ...(typeof snap.brokenMustRules === 'number' && snap.brokenMustRules > 0 ? { brokenMustRules: snap.brokenMustRules } : {}),
    ...(isObj(snap.readiness) ? { readiness: snap.readiness } : {}),
    next: nextSteps({ gameId, snap, owner: { count: items.length, ...(owner.clicks ? { clicks: owner.clicks } : {}), ...(owner.unread ? { unread: owner.unread } : {}) } }),
    owner: items.slice(0, OWNER_SHOWN).map((i) => ({ id: i.id, what: cut(i.said, OWNER_LINE) })),
    ...(items.length > OWNER_SHOWN ? { ownerMore: `${items.length - OWNER_SHOWN} more: poof_inbox` } : {}),
    decisions: decisionIndex(snap),
    ...(unproven.length ? { unproven: Object.fromEntries(unproven) } : {}),
    ...(work.length ? { work: work.slice(0, WORK_SHOWN).map((w) => ({ id: w.id, title: w.title, state: w.state })) } : {}),
    ...(work.length > WORK_SHOWN ? { workMore: `${work.length - WORK_SHOWN} more: part "work"` } : {}),
    ...(thoughts.length ? { thoughts } : {}),
    // Stored data that can not be read: what it is, and the write that repairs it.
    ...(arr(snap.unreadable).length ? { unreadable: snap.unreadable } : {}),
    more: `Answers are cut at ${SHORT_ANSWER} characters. Read more with poof_status_get: dimension (one decision in full), state or area (rows with questions and answers), part (${STATUS_PARTS.join(', ')}).`,
  };
}

/** The decisions of a state or an area, in full. */
export function decisionRows(snapshot: unknown, filter: { state?: string; area?: string }): Rec {
  const snap = isObj(snapshot) ? snapshot : {};
  const rows = decisionsOf(snap)
    .filter(([id, d]) => (!filter.state || d.state === filter.state) && (!filter.area || id.startsWith(`${filter.area}.`)))
    .map(([id, d]) => {
      const source = isObj(d.provenance) ? d.provenance.source : undefined;
      return {
        id, state: d.state, label: d.label, who: d.who, question: d.question,
        ...(d.answer ? { answer: d.answer } : {}), ...(d.proposal ? { proposal: d.proposal } : {}),
        ...(source ? { source } : {}), ...(arr(d.unproven).length ? { unproven: d.unproven } : {}),
      };
    });
  return { gameId: snap.gameId, asOf: snap.asOf, ...filter, total: rows.length, decisions: rows };
}

/** Counts only: acts (with beats), characters (complete when every item of every facet is done or na), inventory groups, indicators. */
function productionSummary(p: unknown): Rec {
  if (!isObj(p)) return { written: false };
  const chars = arr(p.characters).filter(isObj);
  const items = (c: Rec) => Object.values(isObj(c.facets) ? c.facets : {}).filter(isObj).flatMap((f) => arr(f.items).filter(isObj));
  const complete = chars.filter((c) => { const it = items(c); return it.length > 0 && it.every((i) => i.state === 'done' || i.state === 'na'); }).length;
  return {
    written: true, updatedAt: p.updatedAt, acts: arr(p.acts).length, characters: chars.length, charactersComplete: complete,
    beats: arr(p.acts).filter(isObj).reduce((n, a) => n + arr(a.beats).length, 0),
    inventory: arr(p.inventory).filter(isObj).map((g) => ({ id: g.id, room: g.room, kind: g.kind, items: arr(g.items).length })),
    metrics: arr(p.metrics).filter(isObj).map((m) => ({ id: m.id, value: m.value, unit: m.unit, at: m.at })),
  };
}

export function statusPart(snapshot: unknown, part: (typeof STATUS_PARTS)[number]): Rec {
  const s = isObj(snapshot) ? snapshot : {};
  const head = { gameId: s.gameId, asOf: s.asOf };
  if (part === 'problems') {
    const problems = arr(s.blockers).filter(isObj).map((b) => {
      const { openedAt, area, ...rest } = b;
      return { ...rest, openedAt, area };
    });
    return { ...head, total: problems.length, ranking: s.ranking, problems };
  }
  if (part === 'work') return { ...head, total: arr(s.work).length, work: arr(s.work) };
  const areas = arr(s.areas).filter(isObj).map((a) => ({ id: a.id, label: a.label, status: a.status, dimensions: a.dimensions, counts: a.counts }));
  // `gone`, `inNeither`, `notKnown`: how many of the imported files are not there, stated only when there are any.
  const { total, gone, inNeither, notKnown } = isObj(s.assets) ? s.assets : {};
  return {
    ...head,
    ...(isObj(s.meta) ? { meta: s.meta } : {}),
    areas,
    ...(isObj(s.assets) ? { assets: { total, ...(gone ? { gone } : {}), ...(inNeither ? { inNeither } : {}), ...(notKnown ? { notKnown } : {}) } } : {}),
    production: productionSummary(s.production),
  };
}
