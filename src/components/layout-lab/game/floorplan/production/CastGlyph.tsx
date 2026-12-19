'use client';

/**
 * The Characters room at rest: the cast as a dot matrix, one column per character in play order and one row per facet
 * (visual, animation, sound); a dot is filled when that facet is done, half when partial, outlined when to do, dashed
 * when not planned. Under it: how many characters are complete. Scales to the whole cast without words per person.
 */
import { FACET_LABEL, type Production } from '@pof-std/contracts';
import { castByAct, castSummary } from '../productionModel';

export function CastGlyph({ p }: { p: Production }) {
  const cast = castByAct(p).flatMap((g) => g.characters);
  const sum = castSummary(p);
  const label = `${sum.complete} of ${sum.characters} characters complete; `
    + sum.facets.map((f) => `${FACET_LABEL[f.facet]} ${f.tally.done} of ${f.tally.total} done`).join(', ');
  return (
    <div className="fp-castglyph" role="img" aria-label={label} title={label}>
      <span className="fp-castglyph-dots" style={{ gridTemplateColumns: `repeat(${Math.max(1, cast.length)}, 1fr)` }} aria-hidden>
        {(['visual', 'animation', 'sound'] as const).map((facet) =>
          cast.map((c) => {
            const f = c.facets.find((x) => x.facet === facet)!;
            return <i key={`${facet}-${c.c.id}`} data-s={f.state} data-complete={c.complete || undefined} />;
          }))}
      </span>
      <span className="fp-rest-cap"><b>{sum.complete}</b>/{sum.characters} complete</span>
    </div>
  );
}
