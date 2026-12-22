'use client';

/**
 * PROTOTYPES (2026-12-22): three readings of what the Floor Plan's first layer gains from the thinking behind Athena's
 * Lumen (one question, its answer first; light is attention; what needs a person is made of something else). Each is a
 * whole design of its own and takes nothing from today's plan but its data. Nothing here writes.
 */
import { useCallback, useEffect, useState } from 'react';
import { useGameTabs } from '@/components/floor/shell/games';
import { useGame, type Game } from './useGame';
import { Playthrough } from './play/Playthrough';
import { NextAnswer } from './answer/NextAnswer';
import { Dial } from './dial/Dial';
import n from './next.module.css';

export const VIEWS = [{ id: 'play', label: 'Playthrough' }, { id: 'answer', label: 'Next answer' }, { id: 'dial', label: 'One dial' }] as const;
export type View = (typeof VIEWS)[number]['id'];
export interface GameLink { id: string; title: string; waiting?: number; on: boolean; open: () => void }
export interface ViewProps { game: Game; games: GameLink[] }

const BODY = { play: Playthrough, answer: NextAnswer, dial: Dial } as const;

export function FloorNext({ gameId: g0, view: v0 }: { gameId: string; view: View }) {
  const [gameId, setGameId] = useState(g0);
  const [view, setView] = useState<View>(v0);
  const { game, error } = useGame(gameId);
  const tabs = useGameTabs();
  useEffect(() => { window.history.replaceState(null, '', `?v=${view}&g=${gameId}`); }, [view, gameId]);
  const keys = useCallback((e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLElement | null)?.closest?.('input,textarea')) return;
    const to = VIEWS[Number(e.key) - 1];
    if (to) setView(to.id);
  }, []);
  useEffect(() => { window.addEventListener('keydown', keys); return () => window.removeEventListener('keydown', keys); }, [keys]);
  const games = tabs.map((t): GameLink => ({ id: t.id, title: t.title, waiting: t.waiting?.count, on: t.id === gameId, open: () => setGameId(t.id) }));
  const Body = BODY[view];
  return (
    <div className={n.root} data-view={view}>
      {game ? <Body key={`${view}-${gameId}`} game={game} games={games} /> : <p className={n.wait}>{error ? `This game has no plan to read: ${error}` : 'Reading the plan'}</p>}
      <nav className={n.views} aria-label="Prototype">
        {VIEWS.map((v, i) => <button key={v.id} type="button" aria-current={v.id === view || undefined} onClick={() => setView(v.id)}><kbd>{i + 1}</kbd>{v.label}</button>)}
      </nav>
    </div>
  );
}

/** The games, in the type and colour of whichever design is showing. */
export function Games({ games, className }: { games: GameLink[]; className: string }) {
  return (
    <nav className={className} aria-label="Games">
      {games.map((x) => <button key={x.id} type="button" aria-current={x.on || undefined} onClick={x.open}>{x.title}{x.waiting ? <span aria-label={`${x.waiting} waiting for you`}>{x.waiting}</span> : null}</button>)}
    </nav>
  );
}
