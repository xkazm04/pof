'use client';

/**
 * The hall's header strip (it replaces v1's side title block): the game's title, its facts and one-line pitch on the
 * left; readiness and the launch countdown on the right; the live line and the clicks still waiting for Claude Code.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { Countdown } from './Countdown';
import { Readiness } from './Readiness';

export function HallHeader({ snap, title, live }: { snap: StatusSnapshot; title: string; live: boolean }) {
  const facts = [snap.meta.engine, snap.meta.phase, snap.meta.genre].filter(Boolean).join(' · ');
  const waiting = snap.inbox.pending;
  return (
    <header className="fp-hall-head" data-testid="fp-titleblock">
      <div className="fp-hall-title">
        <div className="fp-hall-name"><h3>{title}</h3>{facts && <span className="fp-mono fp-small">{facts}</span>}</div>
        {snap.meta.pitch && <p className="fp-pitch">{snap.meta.pitch}</p>}
        <p className="fp-hall-live" role="status" data-live={live || undefined} data-testid="fp-inbox">
          <span className="fp-live-dot" aria-hidden="true" />{live ? 'Live' : 'Reconnecting to live updates…'}
          {waiting > 0 && <span> · <b>{waiting}</b> {waiting === 1 ? 'click waits' : 'clicks wait'} for Claude Code: it applies them on your next message</span>}
        </p>
      </div>
      <Readiness snap={snap} />
      <Countdown snap={snap} />
    </header>
  );
}
