/**
 * The tech room's indicators from its collection's facts: a reading with a target and a direction, the measured ones
 * without a target, the stack, the open problems. Pure; a target card with no such fact keeps its sentence instead of a
 * drawn track.
 */
import { meetsTarget } from '@/lib/floor/model/target';
import type { FloorL1 } from '@/lib/floor/types';
import { withoutCode } from '@/lib/floor/model/l2/codeText';
import { fmt } from '../model/text';
import { trendOf, type Trend } from './trend';

export interface Indicator {
  id: string;
  label: string;
  value?: number;
  unit: string;
  shown: string;
  target?: number;
  better?: 'higher' | 'lower';
  meets?: boolean;
  /** Track fill, 0..1, with the target at one half; `capped` when the value runs past the track. */
  fill?: number;
  capped?: boolean;
  verdict: string;
  at?: string;
  /** Days this reading is older than the newest reading, when that matters. */
  behind?: number;
  note?: string;
  /** The device it was read on. */
  device?: string;
  trend?: Trend;
}
export interface TechModel { targets: Indicator[]; plain: Indicator[]; stack: { label: string; value: string; note?: string }[]; problems: string[]; newest?: string }

const FILES = 'Its note names files and commands. Read it under Sources.';
const STALE_DAYS = 14;
const DAY = 86_400_000;

function verdictOf(v: number, t: number, better: 'higher' | 'lower'): string {
  if (!t) return v === t ? 'on target' : '';
  const r = v / t;
  const pct = `${Math.round(Math.abs(r - 1) * 100)} %`;
  if (v === t) return 'exactly on target';
  if (better === 'higher') return r >= 2 ? `${r.toFixed(1)} times the target` : r > 1 ? `${pct} above target` : `${pct} short`;
  return r > 1 ? `${pct} over the limit` : `${pct} under the limit`;
}

/** Grouped by indicator, a group with a miss first, and in a group the misses first. */
function together(list: readonly Indicator[]): Indicator[] {
  const rank = (x: Indicator) => (x.meets === false ? 0 : 1);
  const groups = new Map<string, Indicator[]>();
  for (const x of list) groups.set(x.label, [...(groups.get(x.label) ?? []), x]);
  return [...groups.values()].map((g) => g.sort((a, b) => rank(a) - rank(b))).sort((a, b) => rank(a[0]) - rank(b[0])).flat();
}

export function techModel(c: FloorL1): TechModel {
  // A note made of file names is read under Sources, which prints it whole.
  const facts = (c.facts ?? []).map((f) => (f.note ? { ...f, note: withoutCode(f.note) ?? (f.kind === 'stack' ? undefined : FILES) } : f));
  const newest = facts.map((f) => f.at).filter((x): x is string => Boolean(x)).sort().at(-1);
  const behind = (at: string | undefined): number | undefined => {
    if (!at || !newest) return undefined;
    const d = Math.floor((Date.parse(newest) - Date.parse(at)) / DAY);
    return d >= STALE_DAYS ? d : undefined;
  };
  const aimed = facts.flatMap((f, i): Indicator[] => {
    const { value, target, better } = f;
    if (typeof value !== 'number' || target === undefined || !better) return [];
    const ratio = target > 0 ? value / target : 0;
    return [{
      id: `t${i}`, label: f.label, meets: meetsTarget(value, target, better), at: f.at, behind: behind(f.at), note: f.note,
      device: f.device, trend: trendOf(f), value, unit: f.unit ?? '', shown: fmt(value), target, better, fill: Math.min(1, ratio / 2), capped: ratio > 2, verdict: verdictOf(value, target, better),
    }];
  });
  const drawn = new Set(aimed.map((t) => t.label));
  const said = (c.cards ?? []).filter((x) => !x.key && !drawn.has(x.title)).map((x, i): Indicator => {
    const f = facts.find((y) => y.label === x.title);
    return { id: `c${i}`, label: x.title, meets: x.state === 'meets', at: f?.at, behind: behind(f?.at), note: f?.note, unit: '', shown: x.body, verdict: '' };
  });
  const judged = [...aimed, ...said];
  const done = new Set(judged.map((t) => t.label));
  const bare = facts.filter((f) => f.kind !== 'stack' && !(f.target !== undefined && f.better && typeof f.value === 'number') && !said.some((x) => x.label === f.label)).map((f, i): Indicator => ({
    id: `p${i}`, label: f.label, unit: f.unit ?? '', shown: f.value === undefined ? 'Not stated' : typeof f.value === 'number' ? fmt(f.value) : f.value,
    ...(typeof f.value === 'string' && /^(fail|pass)(ed|ing)?$/i.test(f.value) ? { meets: /^pass/i.test(f.value) } : {}),
    verdict: '', device: f.device, trend: trendOf(f), value: typeof f.value === 'number' ? f.value : undefined, at: f.at, behind: behind(f.at), note: f.note,
  }));
  // The readings of one indicator stay together: a device without a target stands with the ones that have it.
  const targets = together([...judged, ...bare.filter((x) => done.has(x.label))]);
  const plain = together(bare.filter((x) => !done.has(x.label)));
  return {
    targets, plain, newest,
    stack: facts.filter((f) => f.kind === 'stack').map((f) => ({ label: f.label, value: String(f.value ?? 'Not stated'), note: f.note })),
    problems: (c.lists ?? []).filter((l) => /blocker/i.test(l.title)).flatMap((l) => l.items),
  };
}
