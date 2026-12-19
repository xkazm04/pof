'use client';

/**
 * Review's queue: a compact roster, one line per draft (its number, its mark as it stands now, its name, the room it
 * sits in when the review spans rooms, and a 28 px picture when the Studio has one: the pick, else the round's first
 * image). The current draft is marked; a settled one reads as settled (its mark, a check and a quieter line). The
 * queue is fixed when Review opens, so a confirmed draft keeps its place. It is a narrow rail the owner can fold away,
 * so it never takes width from the gallery. The room labels are PLAN_ROOMS room ids (`roomLabel(d.room)`).
 */
import { Check } from 'lucide-react';
import { MarkGlyph } from '../DecisionMark';
import { MARK_LABEL, type PlanDecision } from '../model';
import { roomLabel } from '../planModel';
import type { MediaMap } from './useStudioMedia';

/** The 28 px picture for a draft: the picked variant's image, else the live round's first image. */
export function queueThumb(media: MediaMap, id: string): string | undefined {
  const m = media[id];
  return m?.picked?.thumb ?? m?.current?.variants.find((v) => v.thumb)?.thumb;
}

export const isSettledDraft = (d: PlanDecision | undefined) => d !== undefined && d.state !== 'proposed';

export function ReviewQueue({ ids, at, byId, area, media, onIndex }: {
  ids: string[]; at: number; byId: Map<string, PlanDecision>; area: string | null; media: MediaMap; onIndex: (i: number) => void;
}) {
  const done = ids.filter((x) => isSettledDraft(byId.get(x))).length;
  return (
    <nav className="fp-review-queue fp-rv-queue" aria-label="The drafts in this review" data-testid="fp-rv-queue">
      <h4 className="fp-side-h">Queue <span className="fp-side-aside">{done} of {ids.length} settled</span></h4>
      <ol>
        {ids.map((x, i) => {
          const d = byId.get(x);
          const thumb = queueThumb(media, x);
          const settled = isSettledDraft(d);
          return (
            <li key={x}>
              <button type="button" className="fp-review-item focus-ring" aria-current={i === at ? 'step' : undefined}
                data-settled={settled || undefined} title={d?.label ?? x}
                aria-label={`${i + 1}. ${d?.label ?? x}, ${d ? MARK_LABEL[d.state] : 'gone'}`} onClick={() => onIndex(i)}>
                <span className="fp-review-n" aria-hidden="true">{i + 1}</span>
                {d && <MarkGlyph kind={d.mark} size={14} />}
                <span className="fp-review-label">{d?.label ?? x}</span>
                {settled && <Check size={13} aria-hidden className="fp-rv-done" />}
                {!area && d && <span className="fp-review-area">{roomLabel(d.room)}</span>}
                {/* eslint-disable-next-line @next/next/no-img-element -- a Studio file served by the file route */}
                {thumb && <img className="fp-rv-qthumb" src={thumb} alt="" loading="lazy" />}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="fp-keys fp-rv-keys" aria-hidden="true"><kbd>Enter</kbd> confirm <kbd>←</kbd><kbd>→</kbd> step <kbd>Esc</kbd> close</p>
    </nav>
  );
}
