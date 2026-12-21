/**
 * The plate in the stage's corner (prototype `app.js` `renderPlate`): the game's title and an honest one-line census.
 * In development, a plan read from the fixtures says so.
 */
import type { Ref } from 'react';
import p from './Plan.module.css';
import type { FloorL0 } from '@/lib/floor/types';
import type { RoomSummary } from './summary';

const clean = (t: string | undefined) => (t ?? '').replace(/\s*\(.*?\)/g, '').split(',')[0].trim();

export function PlanPlate({ ref, l0, sums, fixture }: { ref: Ref<HTMLDivElement>; l0: FloorL0; sums: readonly RoomSummary[]; fixture: boolean }) {
  const proposed = sums.filter((s) => s.state === 'proposed').length;
  const stage = (l0.meta.maturity ?? '').split(/[;:]/)[0].replace(/\s*\(.*?\)/g, '').trim();
  const genre = clean(l0.meta.genre), engine = clean(l0.meta.engine);
  return (
    <div ref={ref} className={p.plate} aria-live="polite">
      <div className={p.eye}><i />Floor plan {'\u00B7'} L0</div>
      <h1 key={l0.gameId}>{l0.meta.title}</h1>
      <div key={`m-${l0.gameId}`} className={p.meta}>
        {genre && <b>{genre}</b>}{genre && engine ? ' \u00B7 ' : ''}{engine}
        <br />
        {stage ? `${stage} \u00B7 ` : ''}{sums.length - proposed} areas, {proposed} proposed
      </div>
      {fixture && <div className={p.fixture} title="The server has no Floor Plan read model for this game yet: these are the prototype's staged fixtures (development only).">Fixture data, not live</div>}
    </div>
  );
}
