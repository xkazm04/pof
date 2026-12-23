'use client';

/**
 * The sections of the `/sim` page, each from the combat lab's read: time to kill measured (the newest telemetry session
 * that recorded any), time to kill designed (the weapons table's own arithmetic, a perfect shooter), the game tables,
 * the arena stations and the telemetry sessions. Each one that has nothing says what it needs and where it is expected.
 */
import { useState } from 'react';
import type { CombatTable, StationsRead, TelemetrySession } from '@/lib/games/combatLab/combatTypes';
import { PREDICT_RANGES } from '@/lib/games/combatLab/predictTtk';
import { designedBars, measuredBars, sessionGrid, stationGrid, tableGrid } from './simModel';
import { SimBars } from './SimBars';
import { SimGrid } from './SimGrid';
import s from './Sim.module.css';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function MeasuredTtk({ sessions, expected }: { sessions: TelemetrySession[]; expected: string }) {
  const src = sessions.find((x) => x.ttk.length > 0);
  if (!src) {
    const none = sessions.length === 0 ? 'No arena session yet' : `${plural(sessions.length, 'arena session')}, none recorded a time to kill`;
    return <p className={s.empty} data-testid="sim-ttk-empty">{none}. Expected: {expected}.</p>;
  }
  return (
    <>
      <SimBars bars={measuredBars(src.ttk)} testId="sim-ttk" label={`Measured time to kill in seconds by weapon and range, from ${src.file}`} />
      <p className={s.note}>Measured in {src.file}, read from {src.from.label}. Lower is faster.</p>
    </>
  );
}

export function DesignedTtk({ weapons }: { weapons?: CombatTable }) {
  const [range, setRange] = useState<number>(10);
  const [targetId, setTargetId] = useState('');
  const targets = weapons?.targets ?? [];
  if (!weapons || weapons.state !== 'ok' || targets.length === 0) {
    return (
      <p className={s.empty} data-testid="sim-design-empty">
        Needs {weapons?.file ?? 'the weapons table'} with a <code>targets</code> list (each an id and hp) and weapons that carry damage, rof_hz and range_m.
      </p>
    );
  }
  const target = targets.find((x) => x.id === targetId) ?? targets[0];
  const { bars, model } = designedBars(weapons, target, range);
  const left = [['Out of range', model.outOfRange], ['Disabled in the table', model.disabled], ['Not modelled (needs damage, rof_hz, range_m)', model.unmodelled]] as const;
  return (
    <>
      <div className={s.controls}>
        <label>Target{' '}
          <select data-testid="sim-target" value={target.id} onChange={(e) => setTargetId(e.target.value)}>
            {targets.map((x) => <option key={x.id} value={x.id}>{x.id} ({x.hp} hp)</option>)}
          </select>
        </label>
        <span role="group" aria-label="Range" className={s.seg}>
          {PREDICT_RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)}>{r} m</button>
          ))}
        </span>
      </div>
      {bars.length === 0
        ? <p className={s.empty}>No enabled weapon with damage, rof_hz and range_m reaches {range} m.</p>
        : <SimBars bars={bars} testId="sim-design" label={`Designed time to kill in seconds against ${target.id} at ${range} metres, by weapon`} />}
      <p className={s.note}>
        {left.filter(([, ids]) => ids.length).map(([k, ids]) => `${k}: ${ids.join(', ')}. `)}
        A perfect shooter: every shot lands, with no spread, splash or damage over time; reloads and projectile flight are in. Compare it with the measured bars.
      </p>
    </>
  );
}

const TITLE: Record<CombatTable['key'], string> = { weapons: 'Weapons', melee: 'Melee weapons', enemies: 'Enemies', powers: 'Powers' };

export function Tables({ tables }: { tables: CombatTable[] }) {
  return (
    <>
      {tables.map((t) => (
        <section key={t.key} className={s.block} data-testid={`sim-table-${t.key}`} data-state={t.state} aria-label={TITLE[t.key]}>
          <h3>{TITLE[t.key]}{t.state === 'missing' && <span className={s.tag} data-tone="wait">not written yet</span>}{t.state === 'invalid' && <span className={s.tag} data-tone="bad">unreadable</span>}</h3>
          {t.state === 'ok'
            ? <SimGrid grid={tableGrid(t)} testId={`sim-grid-${t.key}`} caption={`${plural(t.rows.length, 'row')} in ${t.file}, read from ${t.from?.label ?? 'the game'}${t.hiddenRows ? `; ${plural(t.hiddenRows, 'more row')} not shown` : ''}${t.hiddenColumns ? `; ${plural(t.hiddenColumns, 'more column')} not shown` : ''}`} />
            : <p className={s.empty}>{t.reason}</p>}
        </section>
      ))}
    </>
  );
}

export function Stations({ stations }: { stations: StationsRead }) {
  if (stations.items.length === 0) return <p className={s.empty} data-testid="sim-stations-empty">No station file yet. {stations.expected}</p>;
  return <SimGrid grid={stationGrid(stations.items)} testId="sim-stations" missing="not in file" caption={`${plural(stations.items.length, 'station')} in ${stations.dir}`} />;
}

export function Sessions({ sessions, expected }: { sessions: TelemetrySession[]; expected: string }) {
  if (sessions.length === 0) return <p className={s.empty} data-testid="sim-sessions-empty">No arena session yet. Expected: {expected}.</p>;
  return <SimGrid grid={sessionGrid(sessions)} testId="sim-sessions" caption={`${plural(sessions.length, 'session')}, newest first`} />;
}
