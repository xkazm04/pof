'use client';

/**
 * A quest's own way to an agent, to its page and to its address. A quest that is a record of the game is handed to
 * "Send a thought" (also by `t` and the "+" menu while it is chosen); one that is not, or a page that can not send,
 * offers the request to copy.
 */
import { useEffect, useMemo } from 'react';
import type { StoryProblem, StoryQuest } from '@/lib/floor/model/story';
import { NetConnections } from '@/components/floor/net/GameNet';
import type { StoryLeadItem } from '@/lib/floor/model/storyPlay';
import { floorHref } from '@/lib/floor/url';
import type { FloorSource } from '../data/floorSource';
import { OpenThoughtLine } from '../l2/TellAbout';
import { thoughtMemory, useCanHand, type RecordTarget } from '../thoughts/thoughtMemory';
import { askAboutProblem, askAboutQuest } from './ask';
import { CopyButton } from '../shared/CopyButton';
import { PlaceLink } from '../shared/PlaceLink';
import { storyAt } from './place';
import s from './Story.module.css';

/** What the map says is wrong with a quest, whole sentences that stand without the page. */
function wrongWith(q: StoryQuest, leads: readonly StoryLeadItem[] = []): string {
  return [
    ...(q.stuck ? [`\u201C${q.title}\u201D can not be reached. ${q.stuck.say}`] : []),
    ...(leads.length ? [`${leads.map((x) => x.say).join(' ')} That is a lead from playing the story through, not proof.`] : []),
  ].join(' ');
}

/** The record a thought about this quest hands over, with what the map says about it; null when it is no record of the game. */
function targetOf(q: StoryQuest, source: FloorSource, gameId: string, says: string): RecordTarget | null {
  const t = q.tell;
  if (!t) return null;
  const roomName = source.peek?.l0(gameId)?.areas.find((a) => a.id === t.room)?.label ?? 'Records';
  return { room: t.room, roomName, id: t.id, name: t.name, open: [], steps: [], ...(says ? { says: `The Story map says: ${says}` } : {}), ...(q.page ? { page: { kind: q.page.kind, key: q.page.key } } : {}) };
}

export function QuestActions({ q, leads, source, gameId }: { q: StoryQuest; leads?: readonly StoryLeadItem[]; source: FloorSource; gameId: string }) {
  const can = useCanHand(gameId), wrong = wrongWith(q, leads);
  const target = useMemo(() => targetOf(q, source, gameId, wrong), [q, source, gameId, wrong]);
  useEffect(() => {
    if (!target || !can) return;
    thoughtMemory.look(gameId, target);
    return () => thoughtMemory.unlook(gameId, target);
  }, [gameId, target, can]);
  const link = () => `${window.location.origin}${floorHref({ gameId, at: storyAt(q.id) })}`;
  return (
    <>
      <div className={s.acts} data-role="story-acts">
        {can && target
          ? <button type="button" className={s.button} data-solid="" aria-keyshortcuts="t" onClick={() => thoughtMemory.tell(gameId)}>Tell an agent about this</button>
          : <CopyButton label="Copy a request about this" text={askAboutQuest(gameId, q.title, wrong)} />}
        {q.page && <PlaceLink className={s.button} at={{ layer: 'item', room: q.page.room, kind: q.page.kind, key: q.page.key }}>Open the quest</PlaceLink>}
        <CopyButton label="Copy a link" text={link} />
      </div>
      <OpenThoughtLine source={source} gameId={gameId} target={target} />
      {source.netNode && q.kind === 'quest' && <NetConnections readNode={source.netNode} key={q.id} gameId={gameId} id={'quest:' + q.id} />}
    </>
  );
}

/** A problem's way to an agent: a thought about the first quest it is about, else the request to copy. */
export function ProblemActions({ p, first, source, gameId }: { p: StoryProblem; first: StoryQuest | undefined; source: FloorSource; gameId: string }) {
  const can = useCanHand(gameId);
  if (!can || !first?.tell) return <CopyButton label="Copy a request about this" text={askAboutProblem(gameId, p.say)} />;
  const tell = () => {
    const target = targetOf(first, source, gameId, p.say);
    if (!target) return;
    thoughtMemory.look(gameId, target);
    thoughtMemory.tell(gameId);
    thoughtMemory.unlook(gameId, target);
  };
  return <button type="button" className={s.back} onClick={tell}>Tell an agent about this</button>;
}
