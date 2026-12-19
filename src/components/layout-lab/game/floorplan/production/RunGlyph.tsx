'use client';

/**
 * The Daily run room at rest: whether an agent is working right now (a live dot and the count, or "quiet" when a run
 * has gone silent), what the newest running run is, and a week of activity as seven bars (history lines per day).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { dailyRunOf, sinceWords } from '../productionModel';

export function RunGlyph({ snap }: { snap: StatusSnapshot }) {
  const d = dailyRunOf(snap);
  const live = d.now.filter((r) => r.look === 'running');
  const top = d.now[0];
  const max = Math.max(1, ...d.days.map((x) => x.n));
  const head = live.length ? `${live.length} running` : top ? `${top.look === 'quiet' ? 'Quiet' : 'Paused'}` : 'Idle';
  const sub = top ? top.w.title : d.lastAt ? `last change ${sinceWords(d.lastAt, snap.asOf)}` : 'no activity yet';
  return (
    <div className="fp-runglyph" data-live={live.length > 0 || undefined}>
      <span className="fp-runglyph-head"><i aria-hidden className="fp-live-dot" /><b>{head}</b></span>
      <span className="fp-runglyph-sub" title={sub}>{sub}</span>
      <span className="fp-runglyph-week" role="img" aria-label={`Activity, last 7 days: ${d.days.map((x) => x.n).join(', ')} changes`}>
        {d.days.map((x, i) => <i key={x.day} data-today={i === d.days.length - 1 || undefined} style={{ height: `${Math.max(8, (100 * x.n) / max)}%` }} />)}
      </span>
    </div>
  );
}
