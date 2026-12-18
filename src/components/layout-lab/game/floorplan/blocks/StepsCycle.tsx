'use client';

/**
 * The loop: numbered stations joined by arrows, the last one filled (where the loop pays out), and, in the hall, the way
 * back dashed under it (a room has no height for it: its filled last station says where the loop turns).
 */
import { ArrowRight, CornerDownLeft } from 'lucide-react';
import { BlockTitle } from './BlockTitle';
import { StateGlyph } from './StateGlyph';
import { stopWord, type StepsB } from './stepsModel';
import type { Density } from './blockContext';

export function StepsCycle({ b, density }: { b: StepsB; density: Density }) {
  const hall = density === 'hall';
  return (
    <div className="fp-cycle" data-density={density} data-block="steps" data-shape="cycle">
      {hall && <BlockTitle title={b.title} aside={`a loop of ${b.items.length}`} />}
      <ol className="fp-cycle-row" aria-label={b.title ?? 'Loop'}>
        {b.items.map((it, i) => (
          <li key={`${it.label}-${i}`} className="fp-cycle-stop" data-state={it.state ?? 'info'} data-last={i === b.items.length - 1 || undefined}>
            <span className="fp-cycle-node">
              <span className="fp-cycle-n" aria-hidden="true">{i + 1}</span>
              {i < b.items.length - 1 && <ArrowRight className="fp-cycle-arrow" size={hall ? 18 : 13} aria-hidden />}
            </span>
            <span className="fp-cycle-label">{it.label}</span>
            {hall && (it.note || (it.state && it.state !== 'info')) && (
              <span className="fp-cycle-note">
                {it.state && it.state !== 'info' && <StateGlyph state={it.state} size={13} />}{stopWord(it)}
              </span>
            )}
            {hall && it.steps && (
              <ul className="fp-substeps">
                {it.steps.map((s) => <li key={s.label}>{s.state && <StateGlyph state={s.state} size={12} />}{s.label}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {hall && <span className="fp-cycle-back" aria-hidden="true"><CornerDownLeft size={12} />back to {b.items[0]?.label}</span>}
    </div>
  );
}
