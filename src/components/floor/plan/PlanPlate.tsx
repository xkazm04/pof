/**
 * The plate in the stage's corner: the game's title and the one thing to look at first, with the recorded reason
 * (`attention.ts`). Genre, engine, stage and area count stand in the header's game tab, so they are not said twice.
 */
import type { Ref } from 'react';
import p from './Plan.module.css';
import type { Attention } from './attention';
import { Tooltip } from '@/components/ui/Tooltip';

export interface PlanPlateProps {
  ref: Ref<HTMLDivElement>;
  gameId: string;
  title: string;
  first: Attention | null;
  fixture: boolean;
  away: boolean;
  onPoint: (first: Attention | null) => void;
  onGo: (first: Attention) => void;
}

export function PlanPlate({ ref, gameId, title, first, fixture, away, onPoint, onGo }: PlanPlateProps) {
  return (
    <div ref={ref} className={p.plate} data-plate data-plate-ui data-away={away || undefined}>
      <h1 key={gameId}>{title}</h1>
      {first && (
        <Tooltip content={[first.label, first.why].filter(Boolean).join(' \u00B7 ')} multiline placement="bottom">
        <button type="button" className={p.first} data-kind={first.kind} aria-label={first.problem ? `Waits for you: ${first.label}${first.why ? `, ${first.why}` : ''}. Opens it in the hall.` : `Look here first: ${first.label}, ${first.why}. Opens the room.`}
          onPointerEnter={() => onPoint(first)} onPointerLeave={() => onPoint(null)} onFocus={() => onPoint(first)} onBlur={() => onPoint(null)} onClick={() => onGo(first)}>
          <i aria-hidden="true">{first.kind === 'needs' ? '!' : first.kind === 'damaged' ? '\u25B3' : '\u00D7'}</i>
          {!first.problem && <span>Look first</span>}<b>{first.label}</b>{first.why && <span className={p.why}>{first.why}</span>}
        </button>
        </Tooltip>
      )}
      {fixture && <div className={p.fixture}>Fixture data, not live</div>}
    </div>
  );
}
