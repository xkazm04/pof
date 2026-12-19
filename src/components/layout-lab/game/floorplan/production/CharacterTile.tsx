'use client';

/**
 * One character in the cast grid: portrait (or a dashed slot), name, a completion mark, and three facet tracks with
 * their counts. The tile is one button: it opens the character's checklists in the third layer.
 */
import { CheckCircle2 } from 'lucide-react';
import { FACET_LABEL, type Facet } from '@pof-std/contracts';
import { ViewImage } from '../blocks/ViewImage';
import type { CharacterCoverage } from '../productionModel';
import { CoverageBar, ratio, tallyWords } from './CoverageBar';

const SHORT: Record<Facet, string> = { visual: 'Vis', animation: 'Anim', sound: 'Snd' };

export function CharacterTile({ cov, onOpen }: { cov: CharacterCoverage; onOpen: () => void }) {
  const { c } = cov;
  const words = `${c.name}${c.role ? `, ${c.role}` : ''}: ${cov.complete ? 'complete' : tallyWords(cov.tally)}. Open the checklist.`;
  return (
    <li className="fp-ctile" data-complete={cov.complete || undefined} data-testid={`fp-char-${c.id}`}>
      <button type="button" className="fp-ctile-hit focus-ring" onClick={onOpen} aria-label={words}>
        <span className="fp-ctile-pic" aria-hidden>
          {c.image ? <ViewImage refTo={c.image} alt="" width={48} height={48} /> : <span className="fp-ctile-nopic">{c.name.slice(0, 1)}</span>}
        </span>
        <span className="fp-ctile-name">
          <b>{c.name}</b>
          {cov.complete && <CheckCircle2 size={14} aria-hidden className="fp-ctile-done" />}
        </span>
        <span className="fp-ctile-facets" aria-hidden>
          {cov.facets.map((f) => (
            <span key={f.facet} className="fp-ctile-facet" data-unplanned={!f.planned || undefined}>
              <span>{SHORT[f.facet]}</span>
              {f.planned ? <CoverageBar t={f.tally} label={FACET_LABEL[f.facet]} size="sm" /> : <span className="fp-cov-none">not planned</span>}
              <span className="fp-mono">{f.planned ? ratio(f.tally) : ''}</span>
            </span>
          ))}
        </span>
      </button>
    </li>
  );
}
