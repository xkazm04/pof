'use client';

/**
 * A room with no records yet. An unmeasured room is not an empty one, so it says in plain words what it would show,
 * why nothing measures it, and the one thing the owner can do: hand their agent a request that names a status
 * operation that exists (`report/roomPurpose`). A room outside the genre asks for nothing.
 */
import { useEffect, useRef, useState } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { AreaState } from '@/lib/floor/states';
import { useFloorAt } from '../shell/route';
import { ArtImg } from './parts/ArtImg';
import { Icon } from './parts/Icon';
import c from './punchcard/controls.module.css';
import { agentRequest, roomPurpose } from './report/roomPurpose';
import s from './empty.module.css';

const MEANING: Readonly<Partial<Record<AreaState, string>>> = {
  'no-source': 'Nothing measures this yet',
  'not-in-genre': 'Outside this genre',
  proposed: 'Proposed area',
  'decision-only': 'Design decisions only',
};

export interface EmptyRoomProps {
  group: string | null;
  eyebrow: string;
  title: string;
  state: AreaState | null;
  note: string;
  symbol: { src: string; fallback?: string } | null;
  onFind?: () => void;
  /** The room and the game; read from the address when the page does not pass them. */
  room?: string;
  gameId?: string;
}

export function EmptyRoom({ group, eyebrow, title, state, note, symbol, onFind, room, gameId }: EmptyRoomProps) {
  const at = useFloorAt();
  const id = room ?? (at.layer === 'room' || at.layer === 'item' ? at.room : undefined);
  const outside = state === 'not-in-genre';
  const purpose = roomPurpose(id, title);
  const find = onFind && <button type="button" className={c.quiet} onClick={onFind}><Icon name="search" />Find another area</button>;
  return (
    <div className={s.empty} data-wing={group ?? undefined} data-testid="room-empty">
      <div className={s.inner} data-alone={outside || undefined}>
        <div>
          <div className={s.hero}>{symbol && <ArtImg src={symbol.src} fallback={symbol.fallback} />}</div>
          <div className={s.eyebrow}>{eyebrow}</div>
          <h1 tabIndex={-1}>{title}</h1>
          <h2>{(state && MEANING[state]) ?? 'No collection available'}</h2>
          <p>{outside ? 'A game of this kind does without it. There is nothing to do here.' : state === 'proposed' && note ? note : purpose.why}</p>
          {outside && <div className={s.lone}>{find}</div>}
        </div>
        {!outside && (
          <section className={s.plan} aria-label="What this room will show">
            <h3>What this room will show</h3>
            <ul>{purpose.shows.map((x) => <li key={x}>{x}</li>)}</ul>
            <div className={s.next}>
              {purpose.ask && <p>Your agent can fill it from the project&rsquo;s own files. Copy the request and paste it into your agent&rsquo;s chat; the room fills once it has written the answer.</p>}
              <div className={s.acts}>{purpose.ask && <CopyRequest text={(g) => agentRequest(gameId ?? g, title, purpose.ask ?? '')} />}{find}</div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

function CopyRequest({ text }: { text: (gameFromAddress: string) => string }) {
  const [said, setSaid] = useState<'idle' | 'copied' | 'failed'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    const game = new URLSearchParams(window.location.search).get('g') ?? 'this game';
    try {
      await navigator.clipboard.writeText(text(game));
      setSaid('copied');
    } catch {
      setSaid('failed');
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid('idle'), UI_TIMEOUTS.copyFeedback);
  };
  return (
    <button type="button" className={s.solid} onClick={copy} data-role="copy-agent-request">
      <Icon name={said === 'copied' ? 'check' : 'file'} size={15} />
      <span aria-live="polite">{said === 'copied' ? 'Copied' : said === 'failed' ? 'The browser refused the copy' : 'Copy the request for your agent'}</span>
    </button>
  );
}
