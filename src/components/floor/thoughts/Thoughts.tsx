'use client';

/**
 * The plan's way to send a thought: the composer (opened through `handle`) and, after a send, the notice with the link
 * to the thought in the Hall. The notice is a band in the page's flow, so it goes where the shell's layers begin. Its own state, so opening it never re-renders the plan or an open room.
 */
import { useEffect, useImperativeHandle, useState, type MouseEvent, type Ref } from 'react';
import s from './Thoughts.module.css';
import { ThoughtComposer } from './ThoughtComposer';
import { thoughtMemory, useThoughtMemory } from './thoughtMemory';
import { ClosingBoundary } from '../shell/held';
import { hrefWithAt, navigate } from '../shell/route';
import type { FloorAt } from '@/lib/floor/url';

export interface ThoughtsHandle { open: () => void }

export interface ThoughtsProps {
  handle: Ref<ThoughtsHandle>;
  gameId: string;
  title: string;
  /** The open room: it names the kind where only one kind is drawn there. */
  room?: string;
  /** The page shows staged data: nothing can be sent. */
  demo?: boolean;
}

/** The thought's matter in the Hall; without its id, the Hall itself. */
const thoughtAt = (gameId: string, thoughtId?: string): FloorAt =>
  (thoughtId ? { layer: 'hall', item: { kind: 'operation', id: `${gameId}:thought:${thoughtId}` } } : { layer: 'hall' });

function Notice({ gameId }: { gameId: string }) {
  const { sent } = useThoughtMemory(gameId);
  if (!sent) return null;
  const at = thoughtAt(gameId, sent.thoughtId);
  const close = () => thoughtMemory.change(gameId, { sent: null });
  const go = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    close();
    navigate(at);
  };
  return (
    <div className={s.notice} role="status" data-role="thought-notice">
      <p>{sent.runner ? `The thought is recorded, but the hidden run did not start: ${sent.runner}`
        : sent.worker === 'session' ? 'Sent. Your session reads it on its next turn.' : 'Sent. The hidden run has started.'}</p>
      <a href={hrefWithAt(at)} onClick={go}>Open it in the Hall</a>
      <button type="button" className={s.quiet} onClick={close}>Dismiss</button>
    </div>
  );
}

export function Thoughts({ handle, gameId, title, room, demo }: ThoughtsProps) {
  const [open, setOpen] = useState(false);
  const { asked } = useThoughtMemory(gameId);
  // A room offers to hand its records over only while this composer can write to the game.
  useEffect(() => {
    thoughtMemory.change(gameId, { canHand: !demo });
    return () => thoughtMemory.change(gameId, { canHand: false, asked: false });
  }, [gameId, demo]);
  useImperativeHandle(handle, () => ({ open: () => { thoughtMemory.attachOpen(gameId); setOpen(true); } }), [gameId]);
  const close = () => { setOpen(false); thoughtMemory.change(gameId, { asked: false }); };
  return (
    <>
      <Notice gameId={gameId} />
      {(open || asked) && <ClosingBoundary onClose={close}><ThoughtComposer gameId={gameId} title={title} room={room} demo={demo} onClose={close} /></ClosingBoundary>}
    </>
  );
}
