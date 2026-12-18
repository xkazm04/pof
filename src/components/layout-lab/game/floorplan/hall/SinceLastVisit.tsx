'use client';

/** The band under the lanes: what changed since the owner's last visit, as a short numbered sequence, oldest first. */
import { ChevronRight, History } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { ago } from '../model';
import { sinceGroups } from './sinceModel';

const MAX = 6;

export function SinceLastVisit({ snap, lastVisit }: { snap: StatusSnapshot; lastVisit: string | null }) {
  const since = lastVisit ?? snap.meta.onboardedAt;
  const groups = sinceGroups(snap.history, since);
  const shown = groups.slice(0, MAX);
  return (
    <section className="fp-since" aria-labelledby="fp-since-h" data-testid="fp-since">
      <p className="fp-kicker" id="fp-since-h">
        <History size={14} aria-hidden />Since your last visit
        <span>· {lastVisit ? ago(lastVisit, snap.asOf) : `first visit, since onboarding ${ago(snap.meta.onboardedAt, snap.asOf)}`}</span>
      </p>
      {shown.length === 0 ? <p className="fp-since-none">Nothing has changed.</p> : (
        <ol className="fp-since-steps">
          {shown.map((g, i) => (
            <li key={g.key} data-last={i === shown.length - 1 || undefined} title={g.sub}>
              <span className="fp-since-n" aria-hidden="true">{i + 1}</span>
              <span className="fp-since-text"><b>{g.text}</b><span>{g.sub}</span></span>
              {i < shown.length - 1 && <ChevronRight className="fp-since-arrow" size={14} aria-hidden />}
            </li>
          ))}
          {groups.length > MAX && <li className="fp-since-more">and {groups.length - MAX} more</li>}
        </ol>
      )}
    </section>
  );
}
