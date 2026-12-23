'use client';

/**
 * `/sim?g=<game>&from=<room>`: the game's combat lab in the Floor Plan's look (descope plan B3, ported from the lab's
 * combat room). Every number is the game's own: its weapons, melee, enemy and power tables, the arena's telemetry
 * sessions and stations, read through `GET /api/games/<g>/combat-lab` from the game root or one lane. The generic ARPG
 * simulators are not here: they know no registered game (owner decision 2026-12-22); agents keep them as MCP tools.
 *
 * Opened from the Enemies and Abilities rooms, whose rows come from the same tables; `from` names the room the way
 * back returns to. A game without a combat lab says so.
 */
import { useState } from 'react';
import '@/components/floor/tokens/tokens.generated.css';
import { FLOOR_PATH, floorHref } from '@/lib/floor/url';
import type { CombatLabRead } from '@/lib/games/combatLab/combatTypes';
import { useCombatLab } from './useCombatLab';
import { DesignedTtk, MeasuredTtk, Sessions, Stations, Tables } from './SimSections';
import s from './Sim.module.css';

export interface SimPageProps {
  gameId: string | null;
  /** The Floor Plan room the page was opened from (`enemies`, `abilities`), for the way back. */
  from: string | null;
  /** The read the server made for the first render; absent or null, the page reads it itself. */
  first?: CombatLabRead | null;
}

export function SimPage({ gameId, from, first = null }: SimPageProps) {
  if (!gameId) {
    return (
      <main className={s.page} data-floor-theme="universal" data-testid="sim-page" aria-labelledby="sim-title">
        <header className={s.head}>
          <a className={s.back} href={FLOOR_PATH}>← Floor Plan</a>
          <h1 id="sim-title">Combat lab</h1>
        </header>
        <p className={s.empty} role="alert">No game named: open this page from a game&apos;s Enemies or Abilities room.</p>
      </main>
    );
  }
  return <SimGame gameId={gameId} from={from} first={first} />;
}

function SimGame({ gameId, from, first }: { gameId: string; from: string | null; first: CombatLabRead | null }) {
  const [source, setSource] = useState('auto');
  const { read, reread, sources } = useCombatLab(gameId, source, first);
  const d = read.kind === 'ok' ? read.data : null;
  const back = floorHref({ gameId, at: from ? { layer: 'room', room: from } : { layer: 'plan' } });
  const picker = d?.sources.length ? d.sources : sources;
  return (
    <main className={s.page} data-floor-theme="universal" data-testid="sim-page" aria-labelledby="sim-title">
      <header className={s.head}>
        <a className={s.back} href={back}>← {from ? 'Back to the room' : 'Floor Plan'}</a>
        <span className={s.eyebrow}>{gameId} · combat lab</span>
        <h1 id="sim-title">Combat lab</h1>
        {picker && picker.length > 0 && (
          <label className={s.controls}>Read from{' '}
            <select data-testid="sim-source" value={source} onChange={(e) => setSource(e.target.value)}>
              {picker.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
          </label>
        )}
        {read.kind === 'ok' && read.staleError && <p className={s.note} role="status">Showing the last read; the latest one failed ({read.staleError}).</p>}
      </header>
      {read.kind === 'loading' && <p className={s.empty} role="status">Reading the combat tables…</p>}
      {read.kind === 'error' && (
        <p className={s.empty} role="alert">
          The combat lab could not be read ({read.message}). <button type="button" className={s.link} onClick={reread}>Try again</button>
        </p>
      )}
      {d && !d.configured && <p className={s.empty} data-testid="sim-unconfigured">{d.reason}</p>}
      {d?.configured && (
        <div className={s.body}>
          <section className={s.block} aria-labelledby="sim-measured">
            <h2 id="sim-measured">Time to kill, measured in the arena</h2>
            <MeasuredTtk sessions={d.telemetry.sessions} expected={d.telemetry.expected} />
          </section>
          <section className={s.block} aria-labelledby="sim-designed">
            <h2 id="sim-designed">Time to kill, from the weapons table</h2>
            <DesignedTtk weapons={d.tables.find((x) => x.key === 'weapons')} />
          </section>
          <section className={s.block} aria-labelledby="sim-tables">
            <h2 id="sim-tables">The game&apos;s tables</h2>
            <Tables tables={d.tables} />
          </section>
          {d.stations && (
            <section className={s.block} aria-labelledby="sim-stations">
              <h2 id="sim-stations">Arena stations</h2>
              <Stations stations={d.stations} />
            </section>
          )}
          <section className={s.block} aria-labelledby="sim-sessions">
            <h2 id="sim-sessions">Arena sessions</h2>
            <Sessions sessions={d.telemetry.sessions} expected={d.telemetry.expected} />
          </section>
        </div>
      )}
    </main>
  );
}
