'use client';

/**
 * The hall's header, one slim line: the live line and the clicks still waiting for Claude Code, then readiness and the
 * launch countdown as compact meters. No game title: the app's top bar names the game (its GAME selector). The engine,
 * phase, genre and pitch ride on the header as a tooltip (and for screen readers). At the right, **Thought**: the owner
 * sends Claude Code something to work on (`thoughts/ThoughtButton`).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { ThoughtButton } from '../thoughts/ThoughtButton';
import { Countdown } from './Countdown';
import { Readiness } from './Readiness';

export function HallHeader({ snap, live }: { snap: StatusSnapshot; live: boolean }) {
  const facts = [snap.meta.engine, snap.meta.phase].filter(Boolean).join(' · ');
  const about = [facts, [snap.meta.genre, snap.meta.pitch].filter(Boolean).join('. ')].filter(Boolean).join('\n');
  const waiting = snap.inbox.pending;
  return (
    <header className="fp-hall-head" data-testid="fp-titleblock" title={about || undefined}>
      {about && <span className="fp-sr">{about}</span>}
      <p className="fp-hall-live" role="status" data-live={live || undefined} data-testid="fp-inbox"
        title={waiting > 0 ? 'Claude Code applies your clicks on your next message' : undefined}>
        <span className="fp-live-dot" aria-hidden="true" />{live ? 'Live' : 'Reconnecting…'}
        {waiting > 0 && <span> · <b>{waiting}</b> {waiting === 1 ? 'click waits' : 'clicks wait'} for Claude Code</span>}
      </p>
      <Readiness snap={snap} />
      <Countdown snap={snap} />
      <ThoughtButton snap={snap} />
    </header>
  );
}
