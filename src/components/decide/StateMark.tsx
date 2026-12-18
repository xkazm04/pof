'use client';

/**
 * A decision or exploration state as glyph + word (colour-blind safe: the shape and the word carry it, the tint only
 * repeats it). `StatusTag` has three levels (ok / warn / bad); a decision has more states than that, so this mark
 * keeps the same glyph-plus-word rule with its own vocabulary.
 */
const GLYPHS: Record<string, { glyph: string; tone: string }> = {
  exploring: { glyph: '◐', tone: 'accent' },
  picked: { glyph: '◆', tone: 'ok' },
  parked: { glyph: '‖', tone: 'muted' },
  open: { glyph: '○', tone: 'muted' },
  asked: { glyph: '?', tone: 'warn' },
  proposed: { glyph: '◇', tone: 'warn' },
  confirmed: { glyph: '●', tone: 'ok' },
  locked: { glyph: '■', tone: 'ok' },
  evidenced: { glyph: '✓', tone: 'ok' },
  blocked: { glyph: '✕', tone: 'bad' },
  na: { glyph: '–', tone: 'muted' },
};

export function StateMark({ state, word }: { state: string; word?: string }) {
  const g = GLYPHS[state] ?? GLYPHS.open;
  return (
    <span className="dc-mark" data-tone={g.tone} data-state={state}>
      <span aria-hidden>{g.glyph}</span> {word ?? state}
    </span>
  );
}
