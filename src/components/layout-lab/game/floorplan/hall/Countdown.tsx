'use client';

/**
 * The launch countdown: "179 days to Next Fest, 14 Jun 2027", then the line from today to launch with a flag per
 * milestone (a done one filled). Shown only when the snapshot has `meta.launchAt`; days are counted from `asOf`.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { daysUntil } from '../model';
import { flagsOf, fmtDay } from '../planModel';

function Flag({ done }: { done: boolean }) {
  return (
    <svg aria-hidden="true" width="12" height="16" viewBox="0 0 12 16" fill="none">
      <path d="M1.5 15V1.5" className="fp-flag-pole" />
      <path d="M1.5 1.5H10.5L8 4.5L10.5 7.5H1.5Z" className="fp-flag" data-done={done || undefined} />
    </svg>
  );
}

export function Countdown({ snap }: { snap: StatusSnapshot }) {
  const at = snap.meta.launchAt;
  const days = daysUntil(at, snap.asOf);
  if (!at || days === null) return null;
  const what = snap.meta.launchLabel ?? 'launch';
  const flags = flagsOf(snap);
  return (
    <div className="fp-countdown" data-testid="fp-countdown">
      <span className="fp-big">
        <b>{Math.abs(days)} {Math.abs(days) === 1 ? 'day' : 'days'}</b>{' '}
        <span>{days >= 0 ? `to ${what}, ${fmtDay(at)}` : `since ${what}, ${fmtDay(at)}`}</span>
      </span>
      {days >= 0 && (
        <ol className="fp-timeline" aria-label={`Milestones to ${what}`}>
          <li className="fp-tl-today" style={{ left: '0%' }}><span className="fp-tl-dot" aria-hidden="true" /><span className="fp-tl-day">Today</span></li>
          {flags.map((f) => (
            <li key={`${f.label}-${f.day}`} className="fp-tl-flag" style={{ left: `${f.pct}%` }} title={f.label}>
              <Flag done={f.done} /><span className="fp-tl-day">{f.day}</span><span className="fp-sr">{f.label}{f.done ? ' (done)' : ''}</span>
            </li>
          ))}
          <li className="fp-tl-end" style={{ left: '100%' }}><Flag done={false} /><span className="fp-tl-day">{fmtDay(at, false)}</span></li>
        </ol>
      )}
    </div>
  );
}
