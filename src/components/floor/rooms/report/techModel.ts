/**
 * The tech room's indicators from its collection: a metric with a target (the read model's target cards) joined with
 * its fact (value, date, note), the measured ones without a target, the stack, the open problems. Pure; a card whose
 * words do not parse keeps its sentence instead of a drawn track.
 */
import type { FloorL1 } from '@/lib/floor/types';
import { fmt } from '../model/text';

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
}
export interface TechModel { targets: Indicator[]; plain: Indicator[]; stack: { label: string; value: string; note?: string }[]; problems: string[]; newest?: string }

const CARD = /^(-?[\d.]+)\s*(.*?)\s*against target (-?[\d.]+) \((higher|lower) is better\)$/;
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

export function techModel(c: FloorL1): TechModel {
  const facts = c.facts ?? [];
  const newest = facts.map((f) => f.at).filter((x): x is string => Boolean(x)).sort().at(-1);
  const behind = (at: string | undefined): number | undefined => {
    if (!at || !newest) return undefined;
    const d = Math.floor((Date.parse(newest) - Date.parse(at)) / DAY);
    return d >= STALE_DAYS ? d : undefined;
  };
  const targets = (c.cards ?? []).filter((x) => !x.key).map((card, i): Indicator => {
    const f = facts.find((x) => x.label === card.title);
    const base = { id: `t${i}`, label: card.title, meets: card.state === 'meets', at: f?.at, behind: behind(f?.at), note: f?.note };
    const m = CARD.exec(card.body);
    if (!m) return { ...base, unit: '', shown: card.body, verdict: '' };
    const value = Number(m[1]);
    const target = Number(m[3]);
    const better = m[4] === 'lower' ? 'lower' as const : 'higher' as const;
    const ratio = target > 0 ? value / target : 0;
    return { ...base, value, unit: m[2], shown: fmt(value), target, better, fill: Math.min(1, ratio / 2), capped: ratio > 2, verdict: verdictOf(value, target, better) };
  }).sort((a, b) => Number(a.meets) - Number(b.meets));
  const done = new Set(targets.map((t) => t.label));
  const plain = facts.filter((f) => f.kind !== 'stack' && !done.has(f.label)).map((f, i): Indicator => ({
    id: `p${i}`, label: f.label, unit: f.unit ?? '', shown: f.value === undefined ? 'Not stated' : typeof f.value === 'number' ? fmt(f.value) : f.value,
    ...(typeof f.value === 'string' && /^(fail|pass)(ed|ing)?$/i.test(f.value) ? { meets: /^pass/i.test(f.value) } : {}),
    verdict: '', at: f.at, behind: behind(f.at), note: f.note,
  })).sort((a, b) => Number(a.meets ?? true) - Number(b.meets ?? true));
  return {
    targets, plain, newest,
    stack: facts.filter((f) => f.kind === 'stack').map((f) => ({ label: f.label, value: String(f.value ?? 'Not stated'), note: f.note })),
    problems: (c.lists ?? []).filter((l) => /blocker/i.test(l.title)).flatMap((l) => l.items),
  };
}
