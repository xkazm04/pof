/**
 * The Floor Plan's pure reading of what a game is made of (`snap.production`) and of the work on it (`snap.work`,
 * `snap.history`): what the Story, Characters, Art, Sound, Tech and Daily run rooms draw. Every count and verdict is derived here
 * from the items the agent wrote; nothing is taken from a stated total. No React, no clock: ages against `asOf`.
 */
import {
  ART_KINDS, FACETS, INVENTORY_KIND_LABEL, METRIC_KINDS, SOUND_KINDS, WORK_QUIET_MS, type CoverageItem, type CoverageState,
  type Facet, type InventoryGroup, type InventoryItem, type InventoryKind, type MetricKind, type Production,
  type ProductionAct, type ProductionCharacter, type StatusSnapshot, type TechMetric, type WorkRun,
} from '@pof-std/contracts';

/* ------------------------------------------------------------ coverage */

/** Done, partial and to-do counts of a list of items; `na` items are left out of `total`. */
export interface Tally { done: number; partial: number; todo: number; total: number }

export function tallyOf(items: readonly { state: CoverageState }[]): Tally {
  const t: Tally = { done: 0, partial: 0, todo: 0, total: 0 };
  for (const i of items) {
    if (i.state === 'na') continue;
    t[i.state] += 1;
    t.total += 1;
  }
  return t;
}

export const addTally = (a: Tally, b: Tally): Tally =>
  ({ done: a.done + b.done, partial: a.partial + b.partial, todo: a.todo + b.todo, total: a.total + b.total });
export const EMPTY_TALLY: Tally = { done: 0, partial: 0, todo: 0, total: 0 };

/** One word for a tally: everything done, nothing started, or in between. A tally with nothing that applies is `na`. */
export function stateOfTally(t: Tally): CoverageState {
  if (t.total === 0) return 'na';
  if (t.done === t.total) return 'done';
  return t.done === 0 && t.partial === 0 ? 'todo' : 'partial';
}

/** Share of the work done, partial counting half: 0..1 (1 when nothing applies). */
export const shareOf = (t: Tally): number => (t.total === 0 ? 1 : (t.done + t.partial / 2) / t.total);

/* ------------------------------------------------------------ characters */

export interface FacetCoverage { facet: Facet; planned: boolean; items: CoverageItem[]; tally: Tally; state: CoverageState | 'unplanned' }

export interface CharacterCoverage {
  c: ProductionCharacter;
  facets: FacetCoverage[];
  tally: Tally;
  /** Every facet planned, and every item of every facet done (or not applying). */
  complete: boolean;
}

export function characterCoverage(c: ProductionCharacter): CharacterCoverage {
  const facets = FACETS.map((facet): FacetCoverage => {
    const f = c.facets[facet];
    if (!f) return { facet, planned: false, items: [], tally: EMPTY_TALLY, state: 'unplanned' };
    const tally = tallyOf(f.items);
    return { facet, planned: true, items: f.items, tally, state: stateOfTally(tally) };
  });
  const tally = facets.reduce((t, f) => addTally(t, f.tally), EMPTY_TALLY);
  const complete = facets.every((f) => f.planned && (f.state === 'done' || f.state === 'na'));
  return { c, facets, tally, complete };
}

export interface ActGroup {
  /** `null`: the characters placed in no act yet. */
  act: ProductionAct | null;
  characters: CharacterCoverage[];
  complete: number;
}

/**
 * The cast grouped by the act each character first appears in, in play order, then the unplaced. An act no character
 * debuts in is left out (it shows in the acts strip, not as an empty grid).
 */
export function castByAct(p: Production): ActGroup[] {
  const order = new Map(p.acts.map((a, i) => [a.id, i]));
  const first = (c: ProductionCharacter) => {
    const idx = c.acts.map((a) => order.get(a)).filter((i): i is number => i !== undefined);
    return idx.length ? Math.min(...idx) : null;
  };
  const groups: ActGroup[] = p.acts.map((act) => ({ act, characters: [], complete: 0 }));
  const unplaced: ActGroup = { act: null, characters: [], complete: 0 };
  for (const c of p.characters) {
    const cov = characterCoverage(c);
    const i = first(c);
    const g = i === null ? unplaced : groups[i];
    g.characters.push(cov);
    if (cov.complete) g.complete += 1;
  }
  return [...groups, unplaced].filter((g) => g.characters.length > 0);
}

/** The whole cast's coverage per facet, and how many characters are complete. */
export function castSummary(p: Production): { characters: number; complete: number; facets: { facet: Facet; tally: Tally }[] } {
  const all = p.characters.map(characterCoverage);
  return {
    characters: all.length,
    complete: all.filter((c) => c.complete).length,
    facets: FACETS.map((facet) => ({ facet, tally: all.reduce((t, c) => addTally(t, c.facets.find((f) => f.facet === facet)!.tally), EMPTY_TALLY) })),
  };
}

/** The acts a character appears in, by label, in play order. */
export function actLabels(p: Production, c: ProductionCharacter): string[] {
  const label = new Map(p.acts.map((a) => [a.id, a.label]));
  return p.acts.filter((a) => c.acts.includes(a.id)).map((a) => label.get(a.id) as string);
}

/* ------------------------------------------------------------ inventory */

export interface GroupCoverage { g: InventoryGroup; tally: Tally; state: CoverageState }

export function inventoryOf(p: Production | undefined, room: 'art' | 'sound'): GroupCoverage[] {
  return (p?.inventory ?? []).filter((g) => g.room === room).map((g) => {
    const tally = tallyOf(g.items);
    return { g, tally, state: stateOfTally(tally) };
  });
}

/** The room's groups sorted into its kinds (`ART_KINDS`, `SOUND_KINDS`), in the kinds' order; empty kinds left out. */
export interface KindShelf {
  kind: InventoryKind;
  label: string;
  /** Every item of the kind's groups, each with the group it came from. */
  items: { it: InventoryItem; group: InventoryGroup }[];
  tally: Tally;
}

export function shelvesOf(p: Production | undefined, room: 'art' | 'sound'): KindShelf[] {
  const kinds: readonly InventoryKind[] = room === 'art' ? ART_KINDS : SOUND_KINDS;
  const groups = (p?.inventory ?? []).filter((g) => g.room === room);
  return kinds.flatMap((kind) => {
    const items = groups.filter((g) => (g.kind ?? 'other') === kind).flatMap((group) => group.items.map((it) => ({ it, group })));
    if (!items.length) return [];
    return [{ kind, label: INVENTORY_KIND_LABEL[kind], items, tally: tallyOf(items.map((x) => x.it)) }];
  });
}

/* ------------------------------------------------------------ story */

export interface ActSpine {
  act: ProductionAct;
  beats: NonNullable<ProductionAct['beats']>;
  tally: Tally;
  /** `unwritten` when the act has no beats yet. */
  state: CoverageState | 'unwritten';
}

/** The acts in play order with their beats' tally. */
export function spineOf(p: Production | undefined): ActSpine[] {
  return (p?.acts ?? []).map((act) => {
    const beats = act.beats ?? [];
    const tally = tallyOf(beats);
    return { act, beats, tally, state: beats.length ? stateOfTally(tally) : 'unwritten' };
  });
}

/** The act to open first: the first one not done (the one being worked on), else the last. */
export function currentAct(spine: readonly ActSpine[]): ActSpine | undefined {
  return spine.find((a) => a.state !== 'done' && a.state !== 'na') ?? spine[spine.length - 1];
}

/* ------------------------------------------------------------ tech indicators */

/** `met`/`missed` against the target; `near` when missing it by no more than 10 %; `none` with no target. */
export type MetricVerdict = 'met' | 'near' | 'missed' | 'none';

export interface MetricView {
  m: TechMetric;
  verdict: MetricVerdict;
  /** The change since the previous numeric value, when there is one. */
  delta?: number;
  /** Numeric values oldest first, the current one last (for a sparkline). */
  series: number[];
}

export function metricViewOf(m: TechMetric): MetricView {
  const series = [...(m.history ?? []).map((h) => h.value), ...(typeof m.value === 'number' ? [m.value] : [])];
  const delta = series.length > 1 ? series[series.length - 1] - series[series.length - 2] : undefined;
  if (typeof m.value !== 'number' || m.target === undefined || !m.better) return { m, verdict: 'none', delta, series };
  const met = m.better === 'higher' ? m.value >= m.target : m.value <= m.target;
  const off = Math.abs(m.value - m.target) / Math.max(Math.abs(m.target), 1e-9);
  return { m, verdict: met ? 'met' : off <= 0.1 ? 'near' : 'missed', delta, series };
}

export interface MetricShelf { kind: MetricKind; views: MetricView[]; devices: string[] }

/** The indicators by kind, in `METRIC_KINDS` order; each shelf names the devices its indicators were measured on. */
export function techOf(p: Production | undefined): MetricShelf[] {
  const all = (p?.metrics ?? []).map(metricViewOf);
  return METRIC_KINDS.flatMap((kind) => {
    const views = all.filter((v) => v.m.kind === kind);
    if (!views.length) return [];
    return [{ kind, views, devices: [...new Set(views.flatMap((v) => (v.m.device ? [v.m.device] : [])))] }];
  });
}

/** "4.7.2", "58 fps", "412 MB": the value with its unit. */
export function metricText(m: TechMetric): string {
  const v = typeof m.value === 'number' ? Number(m.value.toFixed(m.value % 1 ? 1 : 0)).toLocaleString('en-US') : m.value;
  return m.unit ? `${v} ${m.unit}` : String(v);
}

/* ------------------------------------------------------------ the daily run */

export type RunLook = 'planned' | 'running' | 'quiet' | 'paused' | 'done' | 'failed';

export interface RunView { w: WorkRun; look: RunLook; /** Minutes since the last update. */ idleMin: number }

const minutesBetween = (at: string, asOf: string) => Math.max(0, Math.round((Date.parse(asOf) - Date.parse(at)) / 60000));

/** A running run not updated for `WORK_QUIET_MS` is quiet: the agent may have stopped without saying so. */
export function runViewOf(w: WorkRun, asOf: string): RunView {
  const idleMin = minutesBetween(w.updatedAt, asOf);
  const look: RunLook = w.state === 'running' && idleMin * 60000 >= WORK_QUIET_MS ? 'quiet' : w.state;
  return { w, look, idleMin };
}

export interface DailyRun {
  /** Running (fresh), then quiet, then paused. */
  now: RunView[];
  /** Next up, oldest planned first. */
  planned: RunView[];
  /** Finished in the last 24 hours, newest first. */
  today: RunView[];
  /** Finished earlier in the window the snapshot carries. */
  earlier: RunView[];
  /** History lines per day for the last 7 days, oldest first (today last). */
  days: { day: string; n: number }[];
  /** The newest history line's time, when there is one. */
  lastAt: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function dailyRunOf(snap: StatusSnapshot): DailyRun {
  const runs = (snap.work ?? []).map((w) => runViewOf(w, snap.asOf));
  const rank: Record<RunLook, number> = { running: 0, quiet: 1, paused: 2, done: 3, failed: 3, planned: 4 };
  const planned = runs.filter((r) => r.look === 'planned').sort((a, b) => a.w.startedAt.localeCompare(b.w.startedAt));
  const now = runs.filter((r) => rank[r.look] < 3).sort((a, b) => rank[a.look] - rank[b.look] || a.idleMin - b.idleMin);
  const asOf = Date.parse(snap.asOf);
  const ended = runs.filter((r) => rank[r.look] === 3);
  const isToday = (r: RunView) => asOf - Date.parse(r.w.endedAt ?? r.w.updatedAt) < DAY_MS;
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(asOf - (6 - i) * DAY_MS).toISOString().slice(0, 10);
    return { day: d, n: 0 };
  });
  const byDay = new Map(days.map((d) => [d.day, d]));
  for (const h of snap.history) {
    const d = byDay.get(h.at.slice(0, 10));
    if (d) d.n += 1;
  }
  return { now, planned, today: ended.filter(isToday), earlier: ended.filter((r) => !isToday(r)), days, lastAt: snap.history[0]?.at ?? null };
}

/** "just now", "12 min", "3 h", "2 days" since an instant. */
export function sinceWords(at: string, asOf: string): string {
  const m = minutesBetween(at, asOf);
  if (m < 2) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export const RUN_WORD: Record<RunLook, string> = { planned: 'Planned', running: 'Running', quiet: 'Quiet', paused: 'Paused', done: 'Done', failed: 'Failed' };
