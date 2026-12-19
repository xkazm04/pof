'use client';

/**
 * The Characters hall: one band per act (the act each character first appears in, in play order), each a grid of
 * character tiles with their visual, animation and sound coverage, and "N of M complete"; the unplaced last. The cast
 * summary heads it. A tile opens the character's checklists in the third layer.
 */
import { useState } from 'react';
import { FACET_LABEL, type Production } from '@pof-std/contracts';
import { castByAct, castSummary, type CharacterCoverage } from '../productionModel';
import { CharacterModal } from './CharacterModal';
import { CharacterTile } from './CharacterTile';
import { CoverageBar, ratio } from './CoverageBar';

export function CastHall({ p }: { p: Production }) {
  const [open, setOpen] = useState<CharacterCoverage | null>(null);
  const groups = castByAct(p);
  const sum = castSummary(p);
  return (
    <div className="fp-casthall" data-testid="fp-cast-hall">
      <div className="fp-prod-sum">
        <span className="fp-prod-big"><b>{sum.complete}</b>/{sum.characters}<span>characters complete</span></span>
        {sum.facets.map((f) => (
          <span key={f.facet} className="fp-prod-facet">
            <span>{FACET_LABEL[f.facet]}</span><CoverageBar t={f.tally} label={FACET_LABEL[f.facet]} /><b className="fp-mono">{ratio(f.tally)}</b>
          </span>
        ))}
      </div>
      {groups.map((g) => (
        <section key={g.act?.id ?? '_none'} className="fp-actband" aria-label={g.act?.label ?? 'Not placed in an act'}>
          <h4 className="fp-actband-h">
            <b>{g.act?.label ?? 'Not placed yet'}</b>
            <span>{g.characters.length} {g.characters.length === 1 ? 'character' : 'characters'} · {g.complete} complete</span>
          </h4>
          <ul className="fp-cgrid">
            {g.characters.map((c) => <CharacterTile key={c.c.id} cov={c} onOpen={() => setOpen(c)} />)}
          </ul>
        </section>
      ))}
      <CharacterModal p={p} cov={open} onClose={() => setOpen(null)} />
    </div>
  );
}
