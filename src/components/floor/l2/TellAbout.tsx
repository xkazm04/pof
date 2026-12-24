'use client';

/**
 * A record's own way to an agent: the control in its top line that opens "Send a thought" with this record, and one
 * quiet line when a thought about it is already open. The line reads only the Hall the session holds.
 */
import { useEffect, type MouseEvent } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import type { HandedView } from '@/lib/dispatch/handedView';
import { drawnIn } from '@/lib/floor/mergedRooms';
import type { FloorHall } from '@/lib/floor/types';
import type { FloorAt } from '@/lib/floor/url';
import type { FloorSource } from '../data/floorSource';
import { Icon } from '../media/Icon';
import { hrefWithAt, navigate } from '../shell/route';
import { thoughtMemory, useCanHand, type RecordTarget } from '../thoughts/thoughtMemory';
import s from './L2Page.module.css';

export function TellButton({ gameId, target }: { gameId: string; target: RecordTarget | null }) {
  const can = useCanHand(gameId);
  // The shortcut and the + menu ask which record is on screen.
  useEffect(() => {
    thoughtMemory.look(gameId, target);
    return () => thoughtMemory.look(gameId, null);
  }, [gameId, target]);
  if (!can || !target) return null;
  return (
    <Tooltip content="Send a thought about this record">
      <button type="button" className={`${s.action} ${s.tell}`} data-role="l2-tell" aria-keyshortcuts="t" onClick={() => thoughtMemory.tell(gameId)}>
        <Icon name="open" size={14} /> Tell an agent about this
      </button>
    </Tooltip>
  );
}

/** The open thoughts that were handed this record, newest first, as their matters in the Hall. */
export function openThoughtsAbout(hall: FloorHall, target: RecordTarget): string[] {
  return hall.operations.flatMap((op) => {
    const handed = (op as { handed?: HandedView }).handed;
    if (op.kind !== 'thought-recipe' || !op.open || !handed) return [];
    return handed.items.some((i) => i.id === target.id && i.at?.room === drawnIn(target.room)) ? [{ id: op.id, at: op.at }] : [];
  }).sort((a, b) => b.at.localeCompare(a.at)).map((x) => x.id);
}

export function OpenThoughtLine({ source, gameId, target }: { source: FloorSource; gameId: string; target: RecordTarget | null }) {
  const hall = target ? source.peek?.hall?.(gameId) : undefined;
  const ids = hall && target ? openThoughtsAbout(hall, target) : [];
  if (!ids.length) return null;
  const at: FloorAt = { layer: 'hall', item: { kind: 'operation', id: ids[0] } };
  const go = (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    navigate(at);
  };
  return (
    <p className={s.thoughtLine} data-role="l2-thought-open">
      {ids.length === 1 ? 'A thought about this is open.' : `${ids.length} thoughts about this are open.`} <a href={hrefWithAt(at)} onClick={go}>See it in the Hall</a>
    </p>
  );
}
