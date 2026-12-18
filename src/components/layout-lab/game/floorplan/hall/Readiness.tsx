'use client';

/** Readiness in the hall header, one line: "2% ready", a tick per decision (settled tall ink, proven green, the rest pencil), the nouns. */
import type { StatusSnapshot } from '@pof-std/contracts';
import { isSettled, planDecisions } from '../model';

export function Readiness({ snap }: { snap: StatusSnapshot }) {
  const r = snap.readiness;
  const live = planDecisions(snap).filter((d) => d.state !== 'na');
  const ticks = [...live.filter((d) => d.state === 'evidenced'), ...live.filter((d) => isSettled(d.state) && d.state !== 'evidenced'),
    ...live.filter((d) => !isSettled(d.state))];
  const sentence = `${r.pct} percent ready: ${r.settled} of ${r.total} settled, ${r.proven} proven`;
  return (
    <div className="fp-readiness" role="img" aria-label={sentence} data-testid="fp-ready">
      <span className="fp-big"><b>{r.pct}%</b> <span>ready</span></span>
      <span className="fp-ticks-bar" aria-hidden="true">
        {ticks.map((d) => <i key={d.id} data-tick={d.state === 'evidenced' ? 'proven' : isSettled(d.state) ? 'settled' : 'open'} />)}
      </span>
      <span className="fp-mono fp-small">{r.settled} of {r.total} settled · {r.proven} proven</span>
    </div>
  );
}
