'use client';

/**
 * The state of one item inside a view block, by form AND colour (never hue alone): done = green tick, decided = ink
 * tick, partial = half disc, todo = dashed ring, failing = hatched amber diamond, missing = dashed ring, info = a dot.
 * `STATE_WORD` is the item state in words, for labels and the hall's checklist column.
 */
import type { ViewItemState } from '@pof-std/contracts';

export const STATE_WORD: Record<ViewItemState, string> = {
  done: 'done', partial: 'partial', todo: 'not done', failing: 'failing', decided: 'decided', missing: 'missing', info: 'info',
};

function body(s: ViewItemState) {
  switch (s) {
    case 'done':
      return <><circle cx="10" cy="10" r="7.5" style={{ fill: 'var(--lab-ok)' }} />
        <path d="M6.6 10.2l2.3 2.3 4.4-4.9" style={{ stroke: 'var(--fp-sheet)', strokeWidth: 2 }} /></>;
    case 'decided':
      return <><circle cx="10" cy="10" r="7" style={{ fill: 'var(--fp-sheet)', stroke: 'var(--lab-ink)', strokeWidth: 1.8 }} />
        <path d="M6.8 10.2l2.2 2.2 4.2-4.7" style={{ stroke: 'var(--lab-ink)', strokeWidth: 1.8 }} /></>;
    case 'partial':
      return <><circle cx="10" cy="10" r="7" style={{ fill: 'var(--fp-sheet)', stroke: 'var(--lab-ink)', strokeWidth: 1.5 }} />
        <path d="M10 3a7 7 0 0 1 0 14Z" style={{ fill: 'var(--lab-ink)' }} /></>;
    case 'failing':
      return <><path d="M10 1.8L18.2 10L10 18.2L1.8 10Z" style={{ fill: 'var(--fp-sheet)', stroke: 'var(--lab-warn)', strokeWidth: 1.8 }} />
        <path d="M6 10.4l4.4-4.4M7.8 12.6l5-5M10 14.4l4-4" style={{ stroke: 'var(--lab-warn)', strokeWidth: 1.2 }} /></>;
    case 'info':
      return <circle cx="10" cy="10" r="3" style={{ fill: 'var(--lab-muted)' }} />;
    case 'todo':
    case 'missing':
      return <circle cx="10" cy="10" r="6.5" style={{ fill: 'var(--fp-sheet)', stroke: 'var(--fp-pencil)', strokeWidth: 1.3, strokeDasharray: '2.4 2.2' }} />;
  }
}

export function StateGlyph({ state, size = 14 }: { state: ViewItemState; size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 20 20" fill="none" strokeLinecap="round" strokeLinejoin="round"
      data-item-state={state} style={{ flexShrink: 0, display: 'block' }}>
      {body(state)}
    </svg>
  );
}
