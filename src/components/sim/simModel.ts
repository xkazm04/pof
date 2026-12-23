/**
 * Pure models of the `/sim` page (the game's combat lab): bars for time to kill (measured and designed), one row per
 * telemetry session, one per arena station. Nothing absent becomes a zero: a metric a session did not record is
 * "not recorded", a count a station file does not carry is omitted.
 */
import { formatDuration } from '@/lib/format';
import { METRIC_LABEL, type ArenaStation, type CombatTable, type SessionMetric, type TelemetrySession, type TtkPoint } from '@/lib/games/combatLab/combatTypes';
import { predictTtk, type KillTarget, type TtkModel } from '@/lib/games/combatLab/predictTtk';

export interface Bar { label: string; seconds: number; best: boolean }
export type Cell = string | number | boolean;
export interface Row { key: string; values: Record<string, Cell> }
export interface Grid { columns: { key: string; label: string }[]; rows: Row[] }

/** The arena logs floats like 4.199999999999996; two decimals is all a designer reads. */
const round = (v: number) => Math.round(v * 100) / 100;

/** Measured bars, sorted by range then time; the fastest weapon at each range is `best`. */
export function measuredBars(points: TtkPoint[]): Bar[] {
  const fastest = new Map<number, number>();
  for (const p of points) fastest.set(p.rangeM, Math.min(fastest.get(p.rangeM) ?? Infinity, p.seconds));
  return [...points]
    .sort((a, b) => a.rangeM - b.rangeM || a.seconds - b.seconds)
    .map((p) => ({ label: `${p.rangeM} m · ${p.weapon}`, seconds: round(p.seconds), best: fastest.get(p.rangeM) === p.seconds }));
}

/** Designed bars from the weapons table (`predictTtk`), fastest first; every weapon as fast as the first is `best`. */
export function designedBars(weapons: CombatTable, target: KillTarget, rangeM: number): { bars: Bar[]; model: TtkModel } {
  const model = predictTtk(weapons, target, rangeM);
  return { model, bars: model.ready.map((p) => ({ label: `${p.weapon} · ${p.shots} ${p.shots === 1 ? 'shot' : 'shots'}`, seconds: round(p.seconds), best: p.seconds === model.ready[0].seconds })) };
}

const KEYS = Object.keys(METRIC_LABEL) as SessionMetric['key'][];
/** Metrics only some kinds of session carry: their column appears once a session has them. */
const NICHE = new Set<SessionMetric['key']>(['courseTime', 'pitTime', 'pitKills', 'pitWaves', 'coverStops']);

export function sessionGrid(sessions: TelemetrySession[]): Grid {
  const rows: Row[] = sessions.map((s, i) => {
    const values: Record<string, Cell> = { source: s.from.label, age: `${formatDuration(Math.round(s.ageMs / 1000) * 1000)} ago` };
    for (const k of KEYS) {
      const m = s.metrics.find((x) => x.key === k);
      values[k] = m ? round(m.value) : 'not recorded';
    }
    if (s.ttk.length > 0) values.ttkPoints = s.ttk.length;
    // A schema this reader does not know yet stays visible instead of silently empty.
    if (s.metrics.length === 0 && s.ttk.length === 0) Object.assign(values, s.other);
    return { key: `${i}:${s.from.id}/${s.file}`, values: { session: s.file, ...values } };
  });
  const known = new Set<string>(['session', 'source', 'age', 'ttkPoints', ...KEYS]);
  const extra = [...new Set(rows.flatMap((r) => Object.keys(r.values)))].filter((k) => !known.has(k));
  const shown = KEYS.filter((k) => !NICHE.has(k) || sessions.some((s) => s.metrics.some((m) => m.key === k)));
  return {
    rows,
    columns: [
      { key: 'session', label: 'Session' }, { key: 'source', label: 'Read from' }, { key: 'age', label: 'Age' },
      ...shown.map((k) => ({ key: k, label: METRIC_LABEL[k] })),
      ...(rows.some((r) => 'ttkPoints' in r.values) ? [{ key: 'ttkPoints', label: 'Time-to-kill points' }] : []),
      ...extra.map((key) => ({ key, label: key })),
    ],
  };
}

export function stationGrid(items: ArenaStation[]): Grid {
  return {
    columns: [
      { key: 'station', label: 'Station' }, { key: 'area', label: 'Area' }, { key: 'spawns', label: 'Spawns' }, { key: 'props', label: 'Props' },
      { key: 'tuningKeys', label: 'Tuning keys' }, { key: 'measurements', label: 'Measurements' }, { key: 'lane', label: 'Lane' }, { key: 'file', label: 'File' },
    ],
    rows: items.map((s, i) => {
      const values: Record<string, Cell> = s.unreadable
        ? { station: s.file, area: 'unreadable JSON', lane: s.from.label, file: s.file }
        : { station: s.name ?? s.id ?? s.file, lane: s.from.label, file: s.file };
      if (!s.unreadable) for (const k of ['area', 'spawns', 'props', 'tuningKeys', 'measurements'] as const) if (s[k] !== undefined) values[k] = s[k]!;
      return { key: `${i}:${s.from.id}/${s.file}`, values };
    }),
  };
}

export function tableGrid(t: CombatTable): Grid {
  return { columns: t.columns.map((key) => ({ key, label: key })), rows: t.rows.map((r, i) => ({ key: `${i}:${String(r.values.id ?? r.label ?? "")}`, values: r.values })) };
}
