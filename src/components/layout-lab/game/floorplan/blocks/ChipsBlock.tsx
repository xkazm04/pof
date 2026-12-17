'use client';

/** Short labelled chips ("Duels + crowds", "Physics: open"), each with its state glyph; open ones are dashed. */
import type { ViewBlock } from '@pof-std/contracts';
import { BlockTitle } from './BlockTitle';
import { StateGlyph, STATE_WORD } from './StateGlyph';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'chips' }>;

export function ChipsBlock({ b, density }: { b: B; density: Density }) {
  return (
    <div className="fp-chips-block" data-density={density} data-block="chips">
      {density === 'hall' && <BlockTitle title={b.title} />}
      <ul className="fp-chips" aria-label={b.title}>
        {b.items.map((c, i) => {
          const glyph = c.state && c.state !== 'info' && c.state !== 'done' && c.state !== 'decided';
          return (
            <li key={`${c.label}-${i}`} className="fp-chip" data-state={c.state ?? 'info'}>
              {glyph && c.state && <StateGlyph state={c.state} size={13} />}
              <span>{c.label}</span>
              {glyph && c.state && <span className="fp-sr">({STATE_WORD[c.state]})</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
