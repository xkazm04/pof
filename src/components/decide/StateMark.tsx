'use client';

/**
 * A decision or exploration state as glyph + word (colour-blind safe: the shape and the word carry it, the tint only
 * repeats it). Decision states draw the Floor Plan's own marks (`MarkGlyph`) with its words ("Drafted", "Confirmed"),
 * so a decision reads the same on both pages; the exploration's states (exploring / picked / parked) keep text glyphs.
 */
import { MarkGlyph } from '@/components/layout-lab/game/floorplan/DecisionMark';
import { MARK_LABEL, type MarkKind } from '@/components/layout-lab/game/floorplan/model';

const STUDIO: Record<string, { glyph: string; tone: string; word: string }> = {
  exploring: { glyph: '◐', tone: 'accent', word: 'exploring' },
  picked: { glyph: '◆', tone: 'ok', word: 'picked' },
  parked: { glyph: '‖', tone: 'muted', word: 'parked' },
};

const isMark = (s: string): s is MarkKind => s in MARK_LABEL;

export function StateMark({ state, word }: { state: string; word?: string }) {
  const studio = STUDIO[state];
  if (studio || !isMark(state)) {
    const g = studio ?? { glyph: '○', tone: 'muted', word: state };
    return (
      <span className="dc-mark" data-tone={g.tone} data-state={state}>
        <span className="dc-mark-glyph" aria-hidden>{g.glyph}</span>{word ?? g.word}
      </span>
    );
  }
  return (
    <span className="dc-mark" data-state={state}>
      <MarkGlyph kind={state} size={15} />{word ?? MARK_LABEL[state].toLowerCase()}
    </span>
  );
}
