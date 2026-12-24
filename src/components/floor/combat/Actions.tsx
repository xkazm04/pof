'use client';

/**
 * A chosen thing's way to an agent, to the pages of its weapon and enemy, and to its address. A record of the game is handed
 * to "Send a thought" with the sentence of what was chosen; else, or when the page can not send, the request is copied.
 */
import { useEffect, useMemo } from 'react';
import type { CombatSide } from '@/lib/floor/model/combat';
import { floorHref } from '@/lib/floor/url';
import shared from '../story/Story.module.css';
import { CopyButton } from '../shared/CopyButton';
import { PlaceLink } from '../shared/PlaceLink';
import type { FloorSource } from '../data/floorSource';
import { OpenThoughtLine } from '../l2/TellAbout';
import { thoughtMemory, useCanHand, type RecordTarget } from '../thoughts/thoughtMemory';
import { askAbout } from './ask';
import { combatAt, type Chosen } from './place';

function targetOf(side: CombatSide | undefined, source: FloorSource, gameId: string): RecordTarget | null {
  const t = side?.tell;
  if (!side || !t) return null;
  const roomName = source.peek?.l0(gameId)?.areas.find((a) => a.id === t.room)?.label ?? 'Records';
  return { room: t.room, roomName, id: t.id, name: t.name, open: [], steps: [], ...(side.page ? { page: { kind: side.page.kind, key: side.page.key } } : {}) };
}

export function Actions({ source, gameId, chosen, sentence, weapon, enemy }: {
  source: FloorSource; gameId: string; chosen: Chosen; sentence: string; weapon?: CombatSide; enemy?: CombatSide;
}) {
  const can = useCanHand(gameId);
  const handed = weapon?.tell ? weapon : enemy;
  const target = useMemo(() => targetOf(handed, source, gameId), [handed, source, gameId]);
  useEffect(() => {
    if (!target || !can) return;
    thoughtMemory.look(gameId, target);
    return () => thoughtMemory.unlook(gameId, target);
  }, [gameId, target, can]);
  const tell = () => {
    thoughtMemory.tell(gameId);
    // The record alone does not say which number. Words the owner already typed stay as they are.
    if (!thoughtMemory.of(gameId).text.trim()) thoughtMemory.change(gameId, { text: `The Combat lab says: ${sentence} ` });
  };
  const link = () => `${window.location.origin}${floorHref({ gameId, at: combatAt(chosen) })}`;
  const pages = [{ label: 'Open the weapon', side: weapon }, { label: 'Open the enemy', side: enemy }];
  return (
    <>
      <div className={shared.acts} data-role="combat-acts">
        {can && target
          ? <button type="button" className={shared.button} data-solid="" aria-keyshortcuts="t" onClick={tell}>Tell an agent about this</button>
          : <CopyButton label="Copy a request about this" text={askAbout(gameId, sentence)} />}
        {pages.map((p) => (p.side?.page
          ? <PlaceLink key={p.label} className={shared.button} at={{ layer: 'item', room: p.side.page.room, kind: p.side.page.kind, key: p.side.page.key }}>{p.label}</PlaceLink>
          : null))}
        <CopyButton label="Copy a link" text={link} />
      </div>
      <OpenThoughtLine source={source} gameId={gameId} target={target} />
    </>
  );
}
