'use client';

/** The one number a room is about ("5/10 ready", "2,115 assets"): a room's visual at rest, or large in the hall. */
import type { ViewBlock } from '@pof-std/contracts';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'figure' }>;

export function FigureBlock({ b, density }: { b: B; density: Density }) {
  return (
    <div className="fp-figure" data-density={density} data-block="figure" title={density === 'room' ? b.label : undefined}>
      <span className="fp-figure-line">
        <span className="fp-figure-value">{b.value}</span>
        {b.unit && <span className="fp-figure-unit">{b.unit}</span>}
      </span>
      {b.label && <span className="fp-figure-label">{b.label}</span>}
    </div>
  );
}
