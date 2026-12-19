'use client';

/**
 * Review: the drafts one at a time, each filling the hall like a /decide question. The breadcrumb carries where you are
 * ("3 of 7" over a thin progress line) and previous / next. The body is the draft (`ReviewDraft`: kicker, the question
 * as headline, the draft through /decide's parser, the confirm / change controls, a quiet meta line) and, when the
 * Studio has an exploration on it, its round as a gallery beside it (`ReviewGallery`; the winner large once picked).
 * The queue (`ReviewQueue`) is a narrow rail at the right that folds away. Keys: Enter confirms (when focus is not on a
 * control), → next, ← previous, Escape closes. A confirm the server took steps to the next draft. The queue is fixed
 * when Review opens, so a confirmed draft keeps its place and reads as confirmed when you step back to it.
 */
import { useState } from 'react';
import { ChevronLeft, ChevronRight, PanelRightClose, PanelRightOpen } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import { planDecisions } from '../model';
import { roomLabel } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { Breadcrumb, type Crumb } from './Breadcrumb';
import { ReviewActions, ReviewDraft } from './ReviewDraft';
import { ReviewGallery } from './ReviewGallery';
import { isSettledDraft, ReviewQueue } from './ReviewQueue';
import { useStudioMedia } from './useStudioMedia';
import '../floorplan-review.css';

const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]');

export function Review({ snap, area, ids, index, act, onIndex, onHome, onRoom }: {
  snap: StatusSnapshot; area: string | null; ids: string[]; index: number; act: GameStatus['act'];
  onIndex: (i: number) => void; onHome: () => void; onRoom: (area: string) => void;
}) {
  const [queueOpen, setQueueOpen] = useState(true);
  const { media, refetch } = useStudioMedia(snap.gameId, snap.asOf);
  const at = Math.min(Math.max(0, index), Math.max(0, ids.length - 1));
  const id = ids[at];
  const byId = new Map(planDecisions(snap).map((d) => [d.id, d]));
  const d = id ? byId.get(id) : undefined;
  const done = ids.filter((x) => isSettledDraft(byId.get(x))).length;
  const crumbs: Crumb[] = [{ label: 'What needs you', onClick: onHome }];
  if (area) crumbs.push({ label: roomLabel(area), onClick: () => onRoom(area) });
  crumbs.push({ label: area ? 'Review drafts' : 'Review all drafts' });
  const close = () => (area ? onRoom(area) : onHome());

  useSuspendableEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || typing(e.target)) return;
      if (e.key === 'ArrowRight' && at < ids.length - 1) { e.preventDefault(); onIndex(at + 1); }
      else if (e.key === 'ArrowLeft' && at > 0) { e.preventDefault(); onIndex(at - 1); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [at, ids.length, onIndex]);

  const nav = (
    <span className="fp-review-nav" role="group" aria-label="Step through the drafts">
      <span className="fp-review-progress" aria-hidden="true"><i style={{ width: `${ids.length ? (100 * done) / ids.length : 0}%` }} /></span>
      <span className="fp-review-count" data-testid="fp-review-count" aria-live="polite">{ids.length ? `${at + 1} of ${ids.length}` : '0 of 0'}</span>
      <button type="button" className="fp-btn fp-btn-sm focus-ring" aria-label="Previous draft" aria-keyshortcuts="ArrowLeft" title="Previous (←)"
        disabled={at === 0} onClick={() => onIndex(at - 1)}>
        <ChevronLeft size={16} aria-hidden />
      </button>
      <button type="button" className="fp-btn fp-btn-sm focus-ring" aria-label="Next draft" aria-keyshortcuts="ArrowRight" title="Next (→)"
        disabled={at >= ids.length - 1} onClick={() => onIndex(at + 1)}>
        Next<ChevronRight size={16} aria-hidden />
      </button>
      <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" aria-expanded={queueOpen} aria-controls={queueOpen ? 'fp-rv-rail' : undefined}
        aria-label={queueOpen ? 'Hide the queue' : 'Show the queue'} title={queueOpen ? 'Hide the queue' : `Queue: ${done} of ${ids.length} settled`}
        onClick={() => setQueueOpen((o) => !o)}>
        {queueOpen ? <PanelRightClose size={15} aria-hidden /> : <PanelRightOpen size={15} aria-hidden />}Queue
      </button>
    </span>
  );
  const m = id ? media[id] : undefined;
  const gallery = d && m && (m.picked || (m.current && m.current.variants.length > 0))
    ? <ReviewGallery key={`${id}#gallery`} gameId={snap.gameId} dimension={d.id} name={d.label} media={m} onPicked={refetch} />
    : null;
  return (
    <div className="fp-review" data-testid="fp-review">
      <Breadcrumb crumbs={crumbs} right={nav} onClose={close} closeLabel="Close the review" />
      <div className="fp-rv" data-queue={queueOpen || undefined}>
        {id && d ? (
          <div className="fp-rv-body" data-testid="fp-decision" data-dimension={id} data-media={gallery ? 'true' : undefined}>
            <ReviewDraft key={id} snap={snap} d={d} act={act} />
            {gallery}
            <ReviewActions key={`${id}#act`} snap={snap} d={d} act={act} onConfirmed={() => { if (at < ids.length - 1) onIndex(at + 1); }} />
          </div>
        ) : (
          <div className="fp-rv-body fp-hall-pad" data-testid={id ? 'fp-decision' : undefined} data-dimension={id}>
            <p className="fp-detail" role="status">{id ? `This decision is not in the game’s status (${id}).` : 'No drafts are waiting.'}</p>
          </div>
        )}
        {queueOpen && ids.length > 0 && (
          <aside id="fp-rv-rail" className="fp-rv-rail">
            <ReviewQueue ids={ids} at={at} byId={byId} area={area} media={media} onIndex={onIndex} />
          </aside>
        )}
      </div>
    </div>
  );
}
