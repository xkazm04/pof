'use client';

/**
 * Counts by kind ("impacts 5", "characters 1,011"): small whole counts as unit squares, large ones as a bar to scale.
 * A highlighted row is marked twice (the amber diamond and a tinted row), never by hue alone. A room shows four rows.
 */
import type { ViewBlock } from '@pof-std/contracts';
import { BlockTitle } from './BlockTitle';
import { StateGlyph } from './StateGlyph';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'bars' }>;

const fmt = (n: number) => n.toLocaleString('en-US');

export function BarsBlock({ b, density }: { b: B; density: Density }) {
  const room = density === 'room';
  const items = room ? [...b.items].sort((x, y) => y.value - x.value).slice(0, 4) : b.items;
  const max = Math.max(1, ...b.items.map((i) => i.value));
  const units = max <= 12 && b.items.every((i) => Number.isInteger(i.value));
  const total = b.items.reduce((s, i) => s + i.value, 0);
  return (
    <div className="fp-bars" data-density={density} data-block="bars" data-units={units || undefined}>
      {!room && <BlockTitle title={b.title} aside={`${fmt(total)}${b.unit ? ` ${b.unit}` : ''} in all`} />}
      <ul aria-label={b.title ?? 'Counts'}>
        {items.map((it) => (
          <li key={it.label} className="fp-bar-row" data-highlight={it.highlight || undefined}>
            <span className="fp-bar-label">{it.label}</span>
            {units ? (
              <span className="fp-bar-units" aria-hidden="true">
                {Array.from({ length: max }, (_, i) => <i key={i} data-on={i < it.value || undefined} />)}
              </span>
            ) : (
              <span className="fp-bar-track" aria-hidden="true"><i style={{ width: `${(100 * it.value) / max}%` }} /></span>
            )}
            <span className="fp-bar-value">{fmt(it.value)}{b.unit && !units ? ` ${b.unit}` : ''}</span>
            {it.highlight && <span className="fp-bar-mark"><StateGlyph state="failing" size={12} /><span className="fp-sr">marked</span></span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
