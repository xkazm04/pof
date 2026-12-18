'use client';

/**
 * Review: the drafts one at a time inside the hall. The breadcrumb carries where you are ("3 of 7" over a thin progress
 * line) and previous / next; the body is the draft in the decision sheet (its proposal, source and the confirm / change
 * controls), with the queue beside it (each draft's mark as it stands now, the current one marked; any of them opens
 * in place). Keys: Enter confirms (when focus is not on a control), → next, ← previous, Escape closes. A confirm the
 * server took steps to the next draft. The queue is fixed when Review opens, so a confirmed draft keeps its place and
 * reads as confirmed when you step back to it.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { useSuspendableEffect } from '@/hooks/useSuspend';
import { MarkGlyph } from '../DecisionMark';
import { DecisionSheet } from '../DecisionSheet';
import { MARK_LABEL, planDecisions } from '../model';
import { areaLabel } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { Breadcrumb, type Crumb } from './Breadcrumb';

const typing = (t: EventTarget | null) => t instanceof Element && !!t.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]');

export function Review({ snap, area, ids, index, act, onIndex, onHome, onRoom }: {
  snap: StatusSnapshot; area: string | null; ids: string[]; index: number; act: GameStatus['act'];
  onIndex: (i: number) => void; onHome: () => void; onRoom: (area: string) => void;
}) {
  const at = Math.min(Math.max(0, index), Math.max(0, ids.length - 1));
  const id = ids[at];
  const byId = new Map(planDecisions(snap).map((d) => [d.id, d]));
  const done = ids.filter((x) => { const s = byId.get(x)?.state; return s !== undefined && s !== 'proposed'; }).length;
  const crumbs: Crumb[] = [{ label: 'What needs you', onClick: onHome }];
  if (area) crumbs.push({ label: areaLabel(snap, area), onClick: () => onRoom(area) });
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
    </span>
  );
  const queue = (
    <nav className="fp-review-queue" aria-label="The drafts in this review">
      <h4 className="fp-side-h">Queue <span className="fp-side-aside">{done} of {ids.length} settled</span></h4>
      <ol>
        {ids.map((x, i) => {
          const d = byId.get(x);
          return (
            <li key={x}>
              <button type="button" className="fp-review-item focus-ring" aria-current={i === at ? 'step' : undefined}
                aria-label={`${i + 1}. ${d?.label ?? x}, ${d ? MARK_LABEL[d.state] : 'gone'}`} onClick={() => onIndex(i)}>
                <span className="fp-review-n" aria-hidden="true">{i + 1}</span>
                {d && <MarkGlyph kind={d.mark} size={14} />}
                <span className="fp-review-label">{d?.label ?? x}</span>
                {!area && d && <span className="fp-review-area">{areaLabel(snap, d.area)}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
  return (
    <div className="fp-review" data-testid="fp-review">
      <Breadcrumb crumbs={crumbs} right={nav} onClose={close} closeLabel="Close the review" />
      {id ? (
        <div className="fp-split">
          <div className="fp-split-main fp-hall-pad">
            <p className="fp-keys" aria-hidden="true"><kbd>Enter</kbd> confirm <kbd>→</kbd> next <kbd>←</kbd> previous <kbd>Esc</kbd> close</p>
            <DecisionSheet key={id} snap={snap} dimension={id} act={act} layout="single" hotkeys
              onConfirmed={() => { if (at < ids.length - 1) onIndex(at + 1); }} />
          </div>
          <aside className="fp-split-side">{queue}</aside>
        </div>
      ) : (
        <div className="fp-hall-pad"><p className="fp-detail">No drafts are waiting.</p></div>
      )}
    </div>
  );
}
