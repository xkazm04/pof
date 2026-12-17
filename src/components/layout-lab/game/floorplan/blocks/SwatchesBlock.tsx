'use client';

/** The game's palette: a chip per colour (the colour is the game's data, so it is an inline style), name and rule. */
import type { ViewBlock } from '@pof-std/contracts';
import { BlockTitle } from './BlockTitle';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'swatches' }>;

export function SwatchesBlock({ b, density }: { b: B; density: Density }) {
  const room = density === 'room';
  return (
    <div className="fp-swatches" data-density={density} data-block="swatches">
      {!room && <BlockTitle title={b.title} aside={`${b.items.length} colours`} />}
      <ul aria-label={b.title ?? 'Palette'}>
        {b.items.map((s) => (
          <li key={s.name} title={room ? `${s.name}${s.rule ? `: ${s.rule}` : ''}` : undefined}>
            <span className="fp-swatch" style={{ background: s.color }} aria-hidden="true" />
            {room ? <span className="fp-sr">{s.name}</span> : (
              <span className="fp-swatch-text"><b>{s.name}</b>{s.rule && <span>{s.rule}</span>}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
