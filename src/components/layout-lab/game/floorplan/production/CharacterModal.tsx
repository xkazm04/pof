'use client';

/** The third layer for one character: portrait, role, the acts it appears in, and each facet's checklist with notes. */
import { FACET_LABEL, type Production } from '@pof-std/contracts';
import { ViewImage } from '../blocks/ViewImage';
import { actLabels, type CharacterCoverage } from '../productionModel';
import { CoverageBar, tallyWords } from './CoverageBar';
import { CoverageList } from './CoverageList';
import { FpModal } from './FpModal';

export function CharacterModal({ p, cov, onClose }: { p: Production; cov: CharacterCoverage | null; onClose: () => void }) {
  if (!cov) return null;
  const { c } = cov;
  const acts = actLabels(p, c);
  return (
    <FpModal open onClose={onClose} title={c.name} wide>
      <div className="fp-cmodal" data-testid="fp-char-modal">
        <div className="fp-cmodal-head">
          {c.image && <ViewImage refTo={c.image} alt={c.name} width={112} height={112} />}
          <div>
            {c.role && <p className="fp-cmodal-role">{c.role}</p>}
            <p className="fp-small">{acts.length ? `Appears in ${acts.join(', ')}` : 'Not placed in an act yet'}</p>
            <p className="fp-cmodal-state">{cov.complete ? 'Complete' : tallyWords(cov.tally)}</p>
          </div>
        </div>
        <div className="fp-cmodal-facets">
          {cov.facets.map((f) => (
            <section key={f.facet} aria-label={FACET_LABEL[f.facet]}>
              <h4 className="fp-side-h">{FACET_LABEL[f.facet]} <span className="fp-side-aside">{f.planned ? tallyWords(f.tally) : 'not planned'}</span></h4>
              {f.planned && <CoverageBar t={f.tally} label={FACET_LABEL[f.facet]} />}
              {f.planned ? <CoverageList items={f.items.map((i) => ({ name: i.label, state: i.state, note: i.note }))} />
                : <p className="fp-small">Nothing written for this facet yet.</p>}
            </section>
          ))}
        </div>
      </div>
    </FpModal>
  );
}
