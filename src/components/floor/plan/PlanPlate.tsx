/**
 * The plate in the stage's corner: the game's title and the one room to look at first, with the recorded reason
 * (`attention.ts`). Genre, engine, stage and area count stand in the header's game tab, so they are not said twice.
 */
import type { Ref } from 'react';
import p from './Plan.module.css';
import type { Attention } from './attention';

export interface PlanPlateProps {
  ref: Ref<HTMLDivElement>;
  gameId: string;
  title: string;
  first: Attention | null;
  fixture: boolean;
  away: boolean;
  onPoint: (id: string | null) => void;
  onGo: (id: string) => void;
}

export function PlanPlate({ ref, gameId, title, first, fixture, away, onPoint, onGo }: PlanPlateProps) {
  return (
    <div ref={ref} className={p.plate} data-plate data-plate-ui data-away={away || undefined}>
      <h1 key={gameId}>{title}</h1>
      {first && (
        <button type="button" className={p.first} data-kind={first.kind} aria-label={`Look here first: ${first.label}, ${first.why}. Opens the room.`}
          onPointerEnter={() => onPoint(first.id)} onPointerLeave={() => onPoint(null)} onFocus={() => onPoint(first.id)} onBlur={() => onPoint(null)} onClick={() => onGo(first.id)}>
          <i aria-hidden="true">{first.kind === 'needs' ? '!' : '\u00D7'}</i>
          <span>Look first</span><b>{first.label}</b><span>{first.why}</span>
        </button>
      )}
      {fixture && <div className={p.fixture} title="The server has no Floor Plan read model for this game yet: these are the prototype's staged fixtures (development only).">Fixture data, not live</div>}
    </div>
  );
}
