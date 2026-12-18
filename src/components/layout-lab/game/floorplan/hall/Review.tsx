'use client';

/**
 * Review: the drafts one at a time inside the hall ("3 of 7", previous / next), each in the decision sheet with its
 * usual controls, so the owner can confirm drafts in a row (a confirm the server took steps to the next one). The queue
 * is fixed when Review opens, so a confirmed draft keeps its place and reads as confirmed when you step back to it.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { DecisionSheet } from '../DecisionSheet';
import { areaLabel } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { Breadcrumb, type Crumb } from './Breadcrumb';

export function Review({ snap, area, ids, index, act, onIndex, onHome, onRoom }: {
  snap: StatusSnapshot; area: string | null; ids: string[]; index: number; act: GameStatus['act'];
  onIndex: (i: number) => void; onHome: () => void; onRoom: (area: string) => void;
}) {
  const at = Math.min(Math.max(0, index), Math.max(0, ids.length - 1));
  const id = ids[at];
  const crumbs: Crumb[] = [{ label: 'What needs you', onClick: onHome }];
  if (area) crumbs.push({ label: areaLabel(snap, area), onClick: () => onRoom(area) });
  crumbs.push({ label: area ? 'Review drafts' : 'Review all drafts' });
  const close = () => (area ? onRoom(area) : onHome());
  const nav = (
    <span className="fp-review-nav" role="group" aria-label="Step through the drafts">
      <button type="button" className="fp-btn focus-ring" aria-label="Previous draft" disabled={at === 0} onClick={() => onIndex(at - 1)}>
        <ChevronLeft size={16} aria-hidden />Previous
      </button>
      <span className="fp-review-count" data-testid="fp-review-count" aria-live="polite">{ids.length ? `${at + 1} of ${ids.length}` : '0 of 0'}</span>
      <button type="button" className="fp-btn focus-ring" aria-label="Next draft" disabled={at >= ids.length - 1} onClick={() => onIndex(at + 1)}>
        Next<ChevronRight size={16} aria-hidden />
      </button>
    </span>
  );
  return (
    <div className="fp-review" data-testid="fp-review">
      <Breadcrumb crumbs={crumbs} right={nav} onClose={close} closeLabel="Close the review" />
      <div className="fp-hall-pad fp-hall-scroll">
        {id ? <DecisionSheet key={id} snap={snap} dimension={id} act={act} onConfirmed={() => { if (at < ids.length - 1) onIndex(at + 1); }} />
          : <p className="fp-detail">No drafts are waiting.</p>}
      </div>
    </div>
  );
}
