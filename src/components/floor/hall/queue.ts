/**
 * The Hall's rail model (prototype `hall.js` tabs / filterNames / base / accepts / group / groups), pure: given the
 * docket, the view (section, filter, category, search) and what this session already recorded, it answers the
 * section counts, the filters with their counts, and the grouped, ordered list the rail shows and J/K step through.
 */
import type { Docket, Entry } from './docket';
import { queueOf } from './docket';
import { norm } from './format';
import { OPERATION_KIND, type OperationKind } from '@/lib/floor/states';

export const HALL_TABS = ['queue', 'decisions', 'visuals', 'voices', 'ops'] as const;
export type HallTab = (typeof HALL_TABS)[number];

export interface HallView { tab: HallTab; filter: string; area: string; search: string; id: string }
export const DEFAULT_VIEW: HallView = { tab: 'queue', filter: 'all', area: '', search: '', id: '' };

/** The docket's bucket for a question whose new round the agent or a council is making. */
const WITH_AGENT = 'With the agent';

export interface TabInfo { id: HallTab; label: string; icon: string; count: number }

/** The sections, each only where the game has a source for it (For you and Operations always). */
export function tabsOf(d: Docket, done: ReadonlySet<string>): TabInfo[] {
  const t: TabInfo[] = [{ id: 'queue', label: 'For you', icon: 'inbox', count: queueOf(d, done).length }];
  if (d.decisions.length) t.push({ id: 'decisions', label: 'Decisions', icon: 'decision', count: d.decisions.length });
  if (d.visuals.length) t.push({ id: 'visuals', label: 'Art & motion', icon: 'photo', count: d.visuals.length });
  if (d.voices.length) t.push({ id: 'voices', label: 'Casting', icon: 'mic', count: d.voices.length });
  t.push({ id: 'ops', label: 'Operations', icon: 'ops', count: d.ops.length });
  return t;
}

const NO_NEWS: ReadonlySet<string> = new Set();

/** `news`: what came since the owner last looked (`arrived.ts`). */
export function filterNames(d: Docket, v: HallView, news = NO_NEWS): [string, string][] {
  if (v.search) return [];
  if (v.tab === 'queue') return news.size || v.filter === 'new' ? [['all', 'All'], ['new', 'New']] : [];
  if (v.tab === 'decisions' || v.tab === 'visuals') return [['all', 'All'], ['open', 'For you'], ['done', 'Settled']];
  if (v.tab === 'voices') return [['all', 'All'], ['picked', 'Cast'], ['temp', 'TEMP'], ['open', 'Open']];
  // Lanes exist only where operations have a mover; a game whose only operations are judge reviews has none.
  if (v.tab === 'ops' && d.ops.some((e) => !e.stale)) return [['all', 'All'], ['mine', 'Yours'], ['agent', 'Agent'], ['closed', 'Closed']];
  return [];
}

/** The section's records before filters, in the section's order. */
export function baseOf(d: Docket, tab: HallTab, done: ReadonlySet<string>): Entry[] {
  const n = (b: boolean) => Number(b);
  if (tab === 'ops') return [...d.ops].sort((x, y) => n(!!y.op?.open) - n(!!x.op?.open) || n(y.waiting) - n(x.waiting) || String(y.op?.at).localeCompare(String(x.op?.at)));
  if (tab === 'decisions') return d.decisions;
  if (tab === 'visuals') return [...d.visuals].sort((x, y) => n(y.waiting) - n(x.waiting) || y.rounds.length - x.rounds.length);
  if (tab === 'voices') return [...d.voices].sort((x, y) => y.voiceRounds.flatMap((r) => r.takes).length - x.voiceRounds.flatMap((r) => r.takes).length || y.temp.length - x.temp.length);
  return queueOf(d, done);
}

export function accepts(d: Docket, tab: HallTab, e: Entry, k: string, done: ReadonlySet<string>, news = NO_NEWS): boolean {
  if (k === 'all') return true;
  if (tab === 'queue') return news.has(e.id);
  if (tab === 'ops') return k === 'mine' ? e.waiting && !done.has(e.id) : k === 'agent' ? d.agentOps.includes(e) : !e.op?.open || done.has(e.id);
  if (tab === 'voices') return e.voice?.state === k;
  // A question that is with the agent is neither the owner's to answer now nor settled.
  return k === 'open' ? e.waiting && !done.has(e.id) : (!e.waiting && e.bucket !== WITH_AGENT) || !!e.decision?.settled || done.has(e.id);
}

function groupOf(d: Docket, v: HallView, e: Entry, done: ReadonlySet<string>): string {
  if (v.search) return { decision: 'Decisions', voice: 'Casting', op: 'Operations' }[e.kind];
  if (v.tab === 'decisions') return d.areaName(e.area) ?? 'Decisions';
  if (v.tab === 'ops') return done.has(e.id) ? 'This session' : e.op?.open ? (e.waiting ? 'For you' : 'With agents') : e.state;
  if (v.tab === 'visuals') return e.fresh ? 'New rounds' : e.bucket === WITH_AGENT ? WITH_AGENT : e.waiting ? 'Waiting on you' : e.exploration?.state === 'parked' && !e.decision?.settled ? 'Set aside' : 'Recorded';
  return e.bucket;
}

export interface RailGroup { label: string; entries: Entry[] }
export interface RailModel { groups: RailGroup[]; visible: Entry[] }

export function railOf(d: Docket, v: HallView, done: ReadonlySet<string>, news = NO_NEWS): RailModel {
  const term = norm(v.search.trim());
  const items = term
    ? d.entries.filter((e) => term.split(/\s+/).every((t) => e.search.includes(t)))
      .sort((x, y) => Number(norm(y.name).includes(term)) - Number(norm(x.name).includes(term)))
    : baseOf(d, v.tab, done).filter((e) => accepts(d, v.tab, e, v.filter, done, news) && (!v.area || v.area === e.area || v.area === e.op?.kind || v.area === e.bucket));
  const map = new Map<string, Entry[]>();
  for (const e of items) {
    const k = groupOf(d, v, e, done);
    map.set(k, [...(map.get(k) ?? []), e]);
  }
  const groups = [...map].map(([label, entries]) => ({ label, entries }));
  return { groups, visible: groups.flatMap((g) => g.entries) };
}

/** The category select's options for a section (kinds, buckets or decision areas); none when only one exists. */
export function categoriesOf(d: Docket, tab: HallTab, done: ReadonlySet<string>, areas: { id: string; label: string }[]): [string, string][] {
  if (tab === 'voices') return [];
  const c: [string, string][] = tab === 'ops'
    ? [...new Set(d.ops.map((e) => e.op?.kind).filter((k): k is OperationKind => !!k))].map((k) => [k, OPERATION_KIND[k].word])
    : tab === 'queue' ? [...new Set(baseOf(d, tab, done).map((e) => e.bucket))].map((k) => [k, k]) : areas.map((a) => [a.id, a.label]);
  return c.length > 1 ? c : [];
}

export const isDefaultView = (v: HallView) => !v.area && v.filter === 'all' && !v.search;
