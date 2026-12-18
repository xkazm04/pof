'use client';

/**
 * Counts by kind ("impacts 5", "characters 1,011"): small whole counts as unit squares, large ones as a bar to scale.
 * A highlighted row is marked twice (the amber diamond and a tinted row), never by hue alone. A room draws a mini
 * column chart (a highlighted column hatched amber) captioned by its title or bar count (`barsCaption`): the bars may be
 * a subset, so their sum is never shown as a total.
 */
import type { ViewBlock } from '@pof-std/contracts';
import { BlockTitle } from './BlockTitle';
import { StateGlyph } from './StateGlyph';
import { barsCaption } from './progressWords';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'bars' }>;

const fmt = (n: number) => n.toLocaleString('en-US');

export function BarsBlock({ b, density }: { b: B; density: Density }) {
  const room = density === 'room';
  const items = b.items;
  const max = Math.max(1, ...b.items.map((i) => i.value));
  const units = max <= 12 && b.items.every((i) => Number.isInteger(i.value));
  if (room) {
    const cols = b.items.slice(0, 12);
    return (
      <div className="fp-bars-rest" data-density="room" data-block="bars">
        <ul className="fp-cols" aria-label={b.title ?? 'Counts'}>
          {cols.map((it) => (
            <li key={it.label} data-highlight={it.highlight || undefined} title={`${it.label}: ${fmt(it.value)}${b.unit ? ` ${b.unit}` : ''}`}>
              <i style={{ height: `${Math.max(6, (100 * it.value) / max)}%` }} />
              <span className="fp-sr">{it.label}: {fmt(it.value)}</span>
            </li>
          ))}
        </ul>
        <span className="fp-rest-caption" aria-hidden="true" title={barsCaption(b, cols.length)}>{barsCaption(b, cols.length)}</span>
      </div>
    );
  }
  return (
    <div className="fp-bars" data-density={density} data-block="bars" data-units={units || undefined}>
      {!room && <BlockTitle title={b.title} aside={b.unit} />}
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
