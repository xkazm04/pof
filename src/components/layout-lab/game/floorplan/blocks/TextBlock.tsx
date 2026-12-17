'use client';

/** A line of the game's own words; a quote (the pitch) is drawn with the ink rule at its side. */
import type { ViewBlock } from '@pof-std/contracts';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'text' }>;

export function TextBlock({ b, density }: { b: B; density: Density }) {
  if (b.quote) return <blockquote className="fp-text" data-quote data-density={density} data-block="text">{b.text}</blockquote>;
  return <p className="fp-text" data-density={density} data-block="text">{b.text}</p>;
}
