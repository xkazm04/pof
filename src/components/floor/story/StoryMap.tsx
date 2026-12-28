'use client';

/**
 * The Story map of one game, drawn from `FloorStory` alone: the heading, the board, and the pane beside it (what needs a
 * look, or the chosen quest). On a phone one act at a time, and the chosen quest is a pane of its own.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FloorStory, StoryProblem, StoryQuest } from '@/lib/floor/model/story';
import { storyLinks } from '@/lib/floor/story/links';
import { buildBoard, count, findQuests, namesOf, namesShown, saysOf } from './model';
import { Board } from './Board';
import type { Rel } from './Mark';
import { Wires } from './Wires';
import { Tip } from '../shared/Tip';
import { Head } from './Head';
import { Look } from './Look';
import type { StoryLeadItem } from '@/lib/floor/model/storyPlay';
import { QuestPane } from './QuestPane';
import { Legend } from './Legend';
import { changeView, useMapView, viewOf } from './session';
import { chooseQuest, stepBack, usePhone } from './place';
import { useStoryKeys } from './useStoryKeys';
import s from './Story.module.css';

/** Above this many quests the marks are smaller. */
const SMALL_ABOVE = 400;

export interface StoryMapProps {
  story: FloorStory;
  /** The quest the address names; it may be one that is gone. */
  chosen: string | null;
  /** Leave the map (Esc with nothing chosen and nothing filtered). */
  onBack: () => void;
  /** What can be done with the chosen quest. */
  actions?: (q: StoryQuest) => React.ReactNode;
  problemActions?: (p: StoryProblem, first: StoryQuest | undefined) => React.ReactNode;
  /** The leads of the last play-through, by quest: marked on the board, never counted as problems. */
  leads?: ReadonlyMap<string, readonly StoryLeadItem[]>;
  playPane?: (onPick: (id: string) => void) => React.ReactNode;
  addFile?: React.ReactNode;
}
const NO_LEADS: ReadonlyMap<string, readonly StoryLeadItem[]> = new Map();

export function StoryMap({ story, chosen, onBack, actions, problemActions, leads = NO_LEADS, playPane, addFile }: StoryMapProps) {
  const gameId = story.gameId;
  const view = useMapView(gameId);
  const phone = usePhone();
  const boardRef = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLInputElement>(null), roomRef = useRef<HTMLElement>(null);
  const [text, setText] = useState('');
  const problem = useRef(-1);
  const board = useMemo(() => buildBoard(story), [story]);
  const links = useMemo(() => storyLinks(story.quests), [story]);
  const names = useMemo(() => namesOf(story), [story]);
  const labels = useMemo(() => new Map(story.quests.map((q) => [q.id, `${saysOf(q, names)}${leads.has(q.id) ? ', a play-through left a lead' : ''}`])), [story, names, leads]);
  const found = useMemo(() => findQuests(story, names, text), [story, names, text]);
  const me = chosen ? links.by.get(chosen) ?? null : null;
  const rels = useMemo(() => {
    const m = new Map<string, Rel>();
    if (!me) return m;
    for (const id of links.opens(me.id)) m.set(id, 'opens');
    for (const id of [...me.needs, ...me.after]) if (links.by.has(id)) m.set(id, 'needs');
    m.set(me.id, 'me');
    return m;
  }, [me, links]);

  // On a phone the act shown: the one chosen on the strip, else the chosen quest's, else the first with a quest.
  const act = view.act !== undefined ? board.columns.findIndex((c) => c.id === view.act) : -1;
  const shownAct = act >= 0 ? act : me ? board.colOf(me) : Math.max(0, board.columns.findIndex((c) => c.count));
  const cols = useMemo(() => (phone ? [shownAct] : board.columns.map((_, i) => i)), [phone, shownAct, board]);
  // A quest chosen from anywhere brings its act on a phone.
  const meAct = me ? board.columns[board.colOf(me)].id : undefined;
  useLayoutEffect(() => { if (meAct !== undefined) changeView(gameId, { act: meAct }); }, [gameId, chosen, meAct]);

  const named = namesShown(view.names, story.quests.length, phone);
  const pane = phone && me ? 'quest' : 'board';
  // The board is where it was left: after another place, and after a phone's quest pane.
  useLayoutEffect(() => {
    const el = phone ? roomRef.current : boardRef.current;
    if (!el || pane === 'quest') { if (el) el.scrollTop = 0; return; }
    el.scrollTop = viewOf(gameId).top;
    el.scrollLeft = viewOf(gameId).left;
  }, [gameId, phone, pane]);
  // The chosen quest is in view, however it was chosen.
  useLayoutEffect(() => {
    if (pane === 'quest') return;
    boardRef.current?.querySelector('[aria-current]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [chosen, pane, named]);

  const pick = useCallback((id: string) => { setText(''); chooseQuest(id); }, []);
  const press = useCallback((id: string) => { setText(''); chooseQuest(id === chosen ? null : id); }, [chosen]);
  const toggle = useCallback((key: string) => {
    const open = new Set(viewOf(gameId).open);
    if (!open.delete(key)) open.add(key);
    changeView(gameId, { open });
  }, [gameId]);
  const scrolled = useCallback((top: number, left: number) => { if (!phone) changeView(gameId, { top, left }, true); }, [gameId, phone]);
  const nextProblem = (dir: 1 | -1) => {
    const ids = story.problems.flatMap((p) => { const id = p.quests.find((x) => links.by.has(x)); return id ? [id] : []; });
    if (!ids.length) return;
    problem.current = problem.current < 0 && dir < 0 ? ids.length - 1 : (problem.current + dir + ids.length) % ids.length;
    pick(ids[problem.current]);
  };
  useStoryKeys({
    boardRef, inputRef, nextProblem,
    pickFirst: () => { if (found[0]) pick(found[0].id); },
    back: () => { if (text) setText(''); else stepBack(gameId, chosen, onBack); },
  });

  return (
    <section ref={roomRef} className={s.room} data-testid="floor-story" data-pane={phone ? pane : undefined} aria-label="Story map"
      onScroll={(e) => { if (phone && pane === 'board' && e.target === e.currentTarget) changeView(gameId, { top: e.currentTarget.scrollTop, left: 0 }, true); }}>
      <Head story={story} filter={view.filter} onFilter={(filter) => changeView(gameId, { filter })} text={text} onText={setText} found={found} names={names} onPick={pick} inputRef={inputRef} addFile={addFile} />
      {phone && (
        <nav className={s.strip} aria-label="Acts">
          {board.columns.map((c, i) => (
            <button key={c.id ?? ''} type="button" aria-pressed={i === shownAct} onClick={() => changeView(gameId, { act: c.id, top: 0 })}>
              <b>{c.title}</b><small>{count(c.count, 'quest')}</small>
            </button>
          ))}
        </nav>
      )}
      <div className={s.body}>
        <div className={s.boardWrap}>
          <button type="button" className={`${s.chip} ${s.naming}`} data-role="story-names" aria-pressed={named} onClick={() => changeView(gameId, { names: !named })}>Names</button>
          <Board board={board} cols={cols} open={view.open} rels={rels} filter={view.filter} labels={labels} leads={leads} small={story.quests.length > SMALL_ABOVE} named={named}
            boardRef={boardRef} onPick={press} onToggle={toggle} onScroll={scrolled}>
            {!phone && me ? <Wires what={`${me.id}|${[...view.open].join()}|${cols.length}|${named}`} /> : null}
          </Board>
          <Legend quests={story.quests} led={leads.size > 0} chosen={rels.size > 0} />
        </div>
        <aside className={s.side} aria-label={me ? 'The chosen quest' : 'What needs a look'}>
          {chosen && !me && <p className={s.note} role="status" data-role="story-gone">That quest is not on the map any more.</p>}
          {me
            ? <QuestPane q={me} names={names} links={links} onPick={pick} onClose={() => chooseQuest(null)} actions={actions?.(me)} leads={leads.get(me.id)} />
            : <Look story={story} names={names} onPick={pick} problemActions={problemActions} play={playPane?.(pick)} />}
        </aside>
      </div>
      {/* A quest whose name is on the board needs no tip: it would only cover the names around it. */}
      <Tip boardRef={boardRef} selector="[data-q]:not([data-named])" role="story-tip" />
    </section>
  );
}
