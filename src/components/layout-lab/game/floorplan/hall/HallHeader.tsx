'use client';

/**
 * The hall's header, one line: the game's title (its pitch and genre on hover) and its engine and phase, the live line
 * and the clicks still waiting for Claude Code, then readiness and the launch countdown as compact meters.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { Countdown } from './Countdown';
import { Readiness } from './Readiness';

export function HallHeader({ snap, title, live }: { snap: StatusSnapshot; title: string; live: boolean }) {
  const facts = [snap.meta.engine, snap.meta.phase].filter(Boolean).join(' · ');
  const about = [snap.meta.genre, snap.meta.pitch].filter(Boolean).join('. ');
  const waiting = snap.inbox.pending;
  return (
    <header className="fp-hall-head" data-testid="fp-titleblock">
      <div className="fp-hall-name" title={about || undefined}>
        <h3>{title}</h3>{facts && <span className="fp-mono fp-small">{facts}</span>}
        {about && <span className="fp-sr">{about}</span>}
      </div>
      <p className="fp-hall-live" role="status" data-live={live || undefined} data-testid="fp-inbox"
        title={waiting > 0 ? 'Claude Code applies your clicks on your next message' : undefined}>
        <span className="fp-live-dot" aria-hidden="true" />{live ? 'Live' : 'Reconnecting…'}
        {waiting > 0 && <span> · <b>{waiting}</b> {waiting === 1 ? 'click waits' : 'clicks wait'} for Claude Code</span>}
      </p>
      <Readiness snap={snap} />
      <Countdown snap={snap} />
    </header>
  );
}
