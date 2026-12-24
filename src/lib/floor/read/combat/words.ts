/**
 * What an arena test run and a station say, in plain words. Pure. A count of 0 that means nothing of the kind was tried is left
 * out, never shown as a result; a figure whose measure is not known is not shown.
 */
import type { ArenaStation } from '@/lib/games/combatLab/combatTypes';
import { titleOf } from '../l2/entry';

type Fact = { label: string; value: string };
type Rec = Record<string, unknown>;

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const round = (n: number, places = 1): string => String(Number(n.toFixed(places)));

/** The one format whose `ticks` Poof knows: 60 to a second. */
const TICKING = 'gtai.arena-telemetry/1';
const TICKS_PER_S = 60;

/** Spawn ids of the arena: what the target did and how far it stood (`strafe_10m`). */
const SPAWN = /^([a-z]+)_(\d+(?:\.\d+)?)m$/i;
const MOTION: Readonly<Record<string, string>> = { static: 'a target standing still', strafe: 'a target moving side to side', approach: 'a target walking closer' };

function killFacts(v: unknown): Fact[] {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return [];
  return Object.entries(v as Rec).flatMap(([spawn, times]) => {
    const m = SPAWN.exec(spawn), got = Array.isArray(times) ? times.map(num).filter((x): x is number => x !== undefined) : [];
    if (!m || !got.length) return [];
    const what = MOTION[m[1].toLowerCase()] ?? 'a target', mean = got.reduce((a, b) => a + b, 0) / got.length;
    const value = `${round(mean, 2)} s${got.length > 1 ? ` (average of ${got.length} kills)` : ''}`;
    return [{ label: `Time to kill ${what}, ${round(Number(m[2]))} m away`, value }];
  });
}

export function sessionFacts(doc: unknown): Fact[] {
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc)) return [];
  const d = doc as Rec, out: Fact[] = [];
  const add = (label: string, v: number | undefined, unit = '', places = 1) => { if (v !== undefined) out.push({ label, value: `${round(v, places)}${unit}` }); };
  const above = (v: unknown): number | undefined => { const n = num(v); return n !== undefined && n > 0 ? n : undefined; };
  const ticking = d.schema === TICKING, waves = above(d.pit_waves);
  if (ticking) add('Length of the run', above(d.ticks) === undefined ? undefined : above(d.ticks)! / TICKS_PER_S, ' s');
  const shots = above(d.shots), rate = num(d.hit_rate);
  add('Shots fired', shots);
  if (shots !== undefined) add('Shots that hit', rate === undefined ? undefined : rate * 100, '%', 0);
  // Damage and deaths of 0 are a result only where enemies came.
  add('Damage taken', waves === undefined ? above(d.damage_taken) : num(d.damage_taken));
  add('Times knocked out', waves === undefined ? above(d.deaths) : num(d.deaths), '', 0);
  add('Knockdowns', above(d.knockdowns), '', 0);
  add('Enemy shots that passed close by', above(d.dodges), '', 0);
  add('Enemy shots stopped by cover', above(d.shots_stopped_by_cover), '', 0);
  if (waves !== undefined) {
    add('Waves of enemies', waves, '', 0);
    add('Waves cleared', num(d.pit_waves_cleared), '', 0);
    add('Enemies killed', num(d.pit_kills), '', 0);
    add('Time to clear the waves', above(d.pit_done_s), ' s');
  }
  add('Time through the course', above(d.course_time_s), ' s');
  add('Top speed', above(d.top_speed_mps), ' m/s');
  add('Fastest turn', above(d.turn_rate_peak_dps), ' degrees a second', 0);
  // The game writes -1, or no sample at all, for a delay it never measured.
  const delay = num(d.input_latency_mean_ticks), samples = Array.isArray(d.input_latency_ticks) ? d.input_latency_ticks.length : 0;
  if (ticking && samples && delay !== undefined && delay >= 0) add('Delay from a button to the move', (delay * 1000) / TICKS_PER_S, ' ms', 0);
  return [...out, ...killFacts(d.ttk_s)];
}

export function stationFacts(s: ArenaStation): Fact[] {
  const counted = (label: string, n: number | undefined): Fact[] => (n ? [{ label, value: String(n) }] : []);
  return [
    ...(s.area ? [{ label: 'Part of the arena', value: titleOf(s.area) }] : []),
    ...counted('Places where something appears', s.spawns), ...counted('Things standing on the floor', s.props),
    ...counted('Settings that can be changed while it runs', s.tuningKeys), ...counted('Things it measures', s.measurements),
  ];
}
