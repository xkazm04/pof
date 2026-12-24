'use client';

/**
 * A lore entry's own way to an agent: the button that opens "Send a thought" about this entry, the `t` shortcut and the
 * "+" menu speaking about it while it is on screen, and one line when a thought about it is already open.
 */
import { useEffect, useMemo, useState, type MouseEvent } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';
import { LORE_ROOM, OWNER_HOLES, parseLoreKey } from '@/lib/floor/loreEntry';
import type { FloorHall, FloorLore } from '@/lib/floor/types';
import type { FloorAt } from '@/lib/floor/url';
import { subscribeFloor, type FloorSource } from '../data/floorSource';
import { openThoughtsAbout } from '../l2/TellAbout';
import { Icon } from '../media/Icon';
import { hrefWithAt, navigate } from '../shell/route';
import { thoughtMemory, useCanHand, type RecordTarget } from './thoughtMemory';
import s from './Thoughts.module.css';

/** The Hall and the lore as the page holds them, read once and again after a write. */
function useHeld(source: FloorSource, gameId: string, on: boolean): { hall?: FloorHall; lore?: FloorLore | null } {
  const [read, setRead] = useState<{ gameId: string; hall?: FloorHall; lore?: FloorLore | null } | null>(null);
  useEffect(() => {
    if (!on) return;
    let live = true;
    const look = () => {
      void Promise.all([source.hall(gameId), source.lore(gameId)]).then(([hall, lore]) => {
        if (live) setRead({ gameId, ...(hall.ok ? { hall: hall.data } : {}), ...(lore.ok ? { lore: lore.data } : {}) });
      });
    };
    look();
    const stop = subscribeFloor(gameId, look);
    return () => { live = false; stop(); };
  }, [source, gameId, on]);
  return read?.gameId === gameId ? read : { hall: source.peek?.hall(gameId), lore: source.peek?.lore(gameId) };
}

export function TellLore({ gameId, source, entry, label = 'Tell an agent about this' }: {
  gameId: string; source: FloorSource; entry: { key: string; name: string }; label?: string;
}) {
  const can = useCanHand(gameId);
  const { hall, lore } = useHeld(source, gameId, can);
  const at = parseLoreKey(entry.key);
  const kind = at?.type === 'hole' ? lore?.gaps.find((g) => g.id === at.id)?.kind : undefined;
  const ownerDecides = !!kind && OWNER_HOLES.has(kind);
  const type = at?.type, id = at?.id, { key, name } = entry;
  const target = useMemo<RecordTarget | null>(() => (type && id ? {
    room: LORE_ROOM, roomName: 'Codex / lore', id: key, name, open: [], page: { kind: type, key: id }, steps: [], lore: { ownerDecides },
  } : null), [type, id, key, name, ownerDecides]);
  // The shortcut and the + menu ask what is on screen.
  useEffect(() => {
    if (!target || !can) return;
    thoughtMemory.look(gameId, target);
    return () => thoughtMemory.unlook(gameId, target);
  }, [gameId, target, can]);
  if (!can || !target) return null;
  const open = hall ? openThoughtsAbout(hall, target) : [];
  const to: FloorAt | null = open.length ? { layer: 'hall', item: { kind: 'operation', id: open[0] } } : null;
  const go = (e: MouseEvent) => {
    if (!to || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; // a new tab is the browser's
    e.preventDefault();
    navigate(to);
  };
  // Pressed, this button is what the thought is about, also where several stand on one screen.
  const tell = () => { thoughtMemory.look(gameId, target); thoughtMemory.tell(gameId); };
  return (
    <div className={s.tellLore} data-role="lore-tell">
      <Tooltip content="Send a thought about this">
        <button type="button" className={s.quiet} aria-keyshortcuts="t" onClick={tell}><Icon name="open" size={14} /> {label}</button>
      </Tooltip>
      {to ? (
        <p data-role="lore-thought-open">
          {open.length === 1 ? 'A thought about this is open.' : `${open.length} thoughts about this are open.`} <a href={hrefWithAt(to)} onClick={go}>See it in the Hall</a>
        </p>
      ) : null}
    </div>
  );
}
