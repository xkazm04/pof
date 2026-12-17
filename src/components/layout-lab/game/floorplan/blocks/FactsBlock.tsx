'use client';

/** Label / value rows: mono caps labels, plain values. A room shows the first three. */
import type { ViewBlock } from '@pof-std/contracts';
import { BlockTitle } from './BlockTitle';
import type { Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'facts' }>;

export function FactsBlock({ b, density }: { b: B; density: Density }) {
  const rows = density === 'room' ? b.rows.slice(0, 3) : b.rows;
  return (
    <div className="fp-facts-block" data-density={density} data-block="facts">
      {density === 'hall' && <BlockTitle title={b.title} />}
      <dl>
        {rows.map((r) => (
          <div key={r.label} className="fp-fact-row"><dt>{r.label}</dt><dd>{r.value}</dd></div>
        ))}
      </dl>
    </div>
  );
}
