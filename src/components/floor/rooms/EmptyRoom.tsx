'use client';

/**
 * A room with no records yet. An unmeasured room is not an empty one, so it says in plain words what it would show,
 * why nothing measures it, and the one thing the owner can do: hand their agent a request that names a status
 * operation that exists (`report/roomPurpose`). A room outside the genre asks for nothing, and neither does an address
 * that names no room of this game: a request to fill it would add a room nobody planned.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { AreaState } from '@/lib/floor/states';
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
  room: string;
  gameId: string;
  /** The game's plan was read and has no room of this name. */
  absent?: boolean;
  /** What is wrong here and what waits for the owner. */
  band?: ReactNode;
  /** Something of this room can not be read: it is not a room nobody has filled. */
  damaged?: boolean;
}

export function EmptyRoom({ group, eyebrow, title, state, note, symbol, onFind, room, gameId, absent = false, band, damaged = false }: EmptyRoomProps) {
  const outside = state === 'not-in-genre' || absent;
  const purpose = roomPurpose(room, title);
  const find = onFind && <button type="button" className={c.quiet} onClick={onFind}><Icon name="search" />Find another area</button>;
  return (
    <div className={s.frame}>
    {band}
    <div className={s.empty} data-wing={group ?? undefined} data-testid="room-empty">
      <div className={s.inner} data-alone={outside || undefined}>
        <div>
          <div className={s.hero}>{symbol && <ArtImg src={symbol.src} fallback={symbol.fallback} />}</div>
          <div className={s.eyebrow}>{eyebrow}</div>
          <h1 tabIndex={-1}>{title}</h1>
          <h2>{absent ? 'This game has no room with this name' : damaged ? 'What this room held can not be read' : (state === 'no-source' && purpose.empty) || (state && MEANING[state]) || 'No collection available'}</h2>
          <p>{absent ? 'The link may be old, or the room was renamed or removed. The plan shows every room this game has.' : outside ? 'A game of this kind does without it. There is nothing to do here.' : state === 'proposed' && note ? note : purpose.why}</p>
          {outside && <div className={s.lone}>{find}</div>}
        </div>
        {!outside && (
          <section className={s.plan} aria-label="What this room will show">
            <h3>What this room will show</h3>
            <ul>{purpose.shows.map((x) => <li key={x}>{x}</li>)}</ul>
            <div className={s.next}>
              {purpose.ask && <p>Your agent can fill it from the project&rsquo;s own files. Copy the request and paste it into your agent&rsquo;s chat; the room fills once it has written the answer.</p>}
              <div className={s.acts}>{purpose.ask && <CopyRequest text={agentRequest(gameId, title, purpose.ask)} />}{find}</div>
            </div>
          </section>
        )}
      </div>
    </div>
    </div>
  );
}

function CopyRequest({ text }: { text: string }) {
  const [said, setSaid] = useState<'idle' | 'copied' | 'failed'>('idle');
  /** The browser refused once: the text stays on the page to be copied by hand. */
  const [byHand, setByHand] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setSaid('copied');
    } catch {
      setSaid('failed');
      setByHand(true);
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid('idle'), UI_TIMEOUTS.copyFeedback);
  };
  return (
    <>
      <button type="button" className={s.solid} onClick={copy} data-role="copy-agent-request">
        <Icon name={said === 'copied' ? 'check' : 'file'} size={15} />
        <span aria-live="polite">{said === 'copied' ? 'Copied' : said === 'failed' ? 'The browser refused the copy' : 'Copy the request for your agent'}</span>
      </button>
      {byHand && <textarea className={s.byHand} readOnly rows={4} aria-label="The request, to copy by hand" value={text} onFocus={(e) => e.currentTarget.select()} />}
    </>
  );
}
