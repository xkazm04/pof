'use client';

/** The key under the plan: each mark with its count over the whole game, who moves, and the two wall weights. */
import type { StatusSnapshot } from '@pof-std/contracts';
import { Keynote, MarkGlyph } from '../DecisionMark';
import { KEY_ORDER, MARK_LABEL, moverOf, planDecisions, type MarkKind } from '../model';

export function Legend({ snap }: { snap: StatusSnapshot }) {
  const counts = new Map<MarkKind, number>();
  for (const d of planDecisions(snap)) counts.set(d.mark, (counts.get(d.mark) ?? 0) + 1);
  const mine = snap.blockers.filter((b) => moverOf(b).needsHuman);
  const you = mine[0];
  const agent = snap.blockers.find((b) => !moverOf(b).needsHuman);
  return (
    <ul className="fp-legend" aria-label="Key" data-testid="fp-key">
      {KEY_ORDER.filter((k) => (counts.get(k) ?? 0) > 0).map((k) => (
        <li key={k}><MarkGlyph kind={k} size={16} />{MARK_LABEL[k]}<span className="fp-mono">{counts.get(k)}</span></li>
      ))}
      {you && <li><Keynote n="n" severity="attention" mover={moverOf(you)} size={16} />Your move<span className="fp-mono">{mine.length}</span></li>}
      {agent && <li><Keynote n="n" severity="attention" mover={moverOf(agent)} size={16} />Claude Code’s move
        <span className="fp-mono">{snap.blockers.length - mine.length}</span></li>}
      <li><span className="fp-legend-wall" data-walls="heavy" aria-hidden="true" />Settled wall</li>
      <li><span className="fp-legend-wall" data-walls="pencil" aria-hidden="true" />Pencil wall</li>
    </ul>
  );
}
