'use client';

/**
 * The Story map of one game, drawn from `FloorStory` alone: the heading, the board, and the pane beside it (what needs a
 * look, or the chosen quest). On a phone one act at a time, and the chosen quest is a pane of its own.
 */
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { FloorStory, StoryProblem, StoryQuest } from '@/lib/floor/model/story';
import { storyLinks } from '@/lib/floor/story/links';
import { buildBoard, filterWord, findQuests, listingOf, namesOf, namesShown, problemsOf, standsOf, type Filter } from './model';
import { Board } from './Board';
import type { Rel } from './Mark';
import { Wires } from './Wires';
import { Tip } from '../shared/Tip';
import { Head } from './Head';
import { ActStrip } from './ActStrip';
import { Look } from './Look';
import { Listed } from './Listed';
import type { StoryLeadItem } from '@/lib/floor/model/storyPlay';
import { QuestPane } from './QuestPane';
import { Legend } from './Legend';
import { changeView, useMapView, viewOf } from './session';
import { chooseQuest, stepBack, usePhone } from './place';
import { useStoryKeys } from './useStoryKeys';
import { useSteps } from './useSteps';
import { usePane } from './usePane';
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
  const boardRef = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLInputElement>(null), roomRef = useRef<HTMLElement>(null), paneRef = useRef<HTMLElement>(null);
  const [text, setText] = useState('');
  const board = useMemo(() => buildBoard(story), [story]);
  const links = useMemo(() => storyLinks(story.quests), [story]);
  const names = useMemo(() => namesOf(story), [story]);
  const stands = useMemo(() => new Map(story.quests.map((q) => [q.id, `${standsOf(q, names)}${leads.has(q.id) ? ', a play-through left a lead' : ''}`])), [story, names, leads]);
  /** What a screen reader hears for a mark, and the tip of one without its name. */
  const labels = useMemo(() => new Map(story.quests.map((q) => [q.id, `${q.title}. ${stands.get(q.id)}`])), [story, stands]);
  /** The tip of a mark whose name is on the board says only the rest. */
  const rest = useCallback((el: Element) => (el.hasAttribute('data-named') ? stands.get(el.getAttribute('data-q') ?? '') : undefined), [stands]);
  const found = useMemo(() => findQuests(story, names, text), [story, names, text]);
  const listing = useMemo(() => listingOf(story, board, view.filter), [story, board, view.filter]);
  // What stays lit on the board: what the search finds while there are words in it, else what the filter leaves.
  const searching = !!text.trim();
  const only = useMemo(() => (searching ? new Set(found.map((q) => q.id)) : view.filter ? new Set(listing.ids) : null), [searching, found, view.filter, listing]);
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
  // On a phone one of them at a time; under a filter its list says more than a board of which most is dimmed.
  const pane = !phone ? 'board' : me ? 'quest' : view.filter ? 'list' : 'board';
  // The board is where it was left: after another place, and after a phone's quest pane.
  useLayoutEffect(() => {
    const el = phone ? roomRef.current : boardRef.current;
    if (!el || pane !== 'board') return;
    el.scrollTop = viewOf(gameId).top;
    el.scrollLeft = viewOf(gameId).left;
  }, [gameId, phone, pane]);
  // The chosen quest is in view, however it was chosen.
  useLayoutEffect(() => {
    if (pane !== 'board') return;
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
  /** Another act begins at its first row, also when the strip was pressed from far down. */
  const showAct = (id: string | null) => {
    const el = roomRef.current, top = Math.min(el?.scrollTop ?? 0, el?.querySelector<HTMLElement>('[data-role="story-head"]')?.offsetHeight ?? 0);
    changeView(gameId, { act: id, top });
    if (el) el.scrollTop = top;
  };
  const setFilter = (filter: Filter | null) => changeView(gameId, { filter, paneTop: 0 });
  const steps = useSteps(listing, chosen);
  usePane({ gameId, paneRef, scrollRef: phone ? roomRef : paneRef, quest: me?.id ?? null, list: phone && pane === 'board' ? null : view.filter ?? 'look' });
  useStoryKeys({
    boardRef, inputRef, step: (dir) => { setText(''); steps.go(dir); },
    pickFirst: () => { if (found[0]) pick(found[0].id); },
    back: () => { if (text) setText(''); else stepBack(gameId, chosen, onBack); },
  });

  return (
    <section ref={roomRef} className={s.room} data-testid="floor-story" data-pane={phone ? pane : undefined} aria-label="Story map"
      onScroll={(e) => { if (phone && pane !== 'quest') changeView(gameId, pane === 'list' ? { paneTop: e.currentTarget.scrollTop } : { top: e.currentTarget.scrollTop, left: 0 }, true); }}>
      <Head story={story} filter={view.filter} onFilter={setFilter} text={text} onText={setText} found={found} names={names} onPick={pick} inputRef={inputRef} addFile={addFile} />
      {phone && <ActStrip columns={board.columns} shown={shownAct} onAct={showAct} />}
      <div className={s.body}>
        <div className={s.boardWrap}>
          <button type="button" className={`${s.chip} ${s.naming}`} data-role="story-names" aria-pressed={named} onClick={() => changeView(gameId, { names: !named })}>Names</button>
          <Board board={board} cols={cols} open={view.open} rels={rels} only={only} focused={rels.size > 0 && !searching} labels={labels} leads={leads} small={story.quests.length > SMALL_ABOVE} named={named}
            boardRef={boardRef} onPick={press} onToggle={toggle} onScroll={scrolled}>
            {!phone && me ? <Wires what={`${me.id}|${[...view.open].join()}|${cols.length}|${named}`} /> : null}
          </Board>
          <Legend quests={story.quests} led={leads.size > 0} />
        </div>
        <aside ref={paneRef} className={s.side} aria-label={me ? 'The chosen quest' : view.filter ? 'The quests of the filter' : 'What needs a look'}
          onScroll={(e) => { if (!phone && !me) changeView(gameId, { paneTop: e.currentTarget.scrollTop }, true); }}>
          {chosen && !me && <p className={s.note} role="status" data-role="story-gone">That quest is not on the map any more.</p>}
          {me
            ? <QuestPane q={me} names={names} links={links} onPick={pick} onClose={() => chooseQuest(null)} back={view.filter ? filterWord(view.filter) : phone ? 'The map' : 'What needs a look'}
              steps={steps} problems={problemsOf(story, me)} actions={actions?.(me)} leads={leads.get(me.id)} />
            : view.filter ? <Listed story={story} filter={view.filter} ids={listing.ids} names={names} onPick={pick} onClose={() => setFilter(null)} />
            : <Look story={story} names={names} onPick={pick} problemActions={problemActions} play={playPane?.(pick)} />}
        </aside>
      </div>
      {/* On a phone nothing hovers: a press on a name opens the quest, which says all of it. */}
      <Tip boardRef={boardRef} selector={phone ? '[data-q]:not([data-named])' : '[data-q]'} rest={rest} role="story-tip" />
    </section>
  );
}
