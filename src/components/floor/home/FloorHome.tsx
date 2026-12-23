'use client';

/**
 * `/`: the Floor Plan of the game the address names, or of the one opened last. The plan opens at once, before the list
 * of games has arrived; the list then only speaks up when there is nothing to open: no game yet, a game this Poof does
 * not know, or one whose folder cannot be read.
 */
import { useEffect } from 'react';
import FloorApp from '../FloorApp';
import { FloorBoot } from '../shell/Boot';
import { chooseGame, useCurrentGame } from '../shell/currentGame';
import { sampleAsked } from '../shell/sample';
import { useGamesList } from '@/stores/gamesListStore';
import { HomeNotice } from './HomeNotice';

export function FloorHome() {
  const named = useCurrentGame();
  const { status, games, load } = useGamesList();
  const listed = status === 'ok';
  // Nobody named a game: the first one that can be read, else the first.
  const id = named ?? (listed && named === null ? (games.find((g) => !g.problem) ?? games[0])?.id ?? null : null);
  const game = games.find((g) => g.id === id);
  // A copied address always names its game; only a game that is in the list is remembered.
  const known = game?.id;
  useEffect(() => { if (known) chooseGame(known); }, [known]);

  if (named === undefined || (!id && !listed && status !== 'error')) return <FloorBoot />;
  // Sample data belongs to no game of this Poof, so its game need not be in the list.
  if (id && (!listed || (game && !game.problem) || sampleAsked())) return <FloorApp gameId={id} title={game?.title ?? ''} />;
  return <HomeNotice asked={id} game={game} games={games} unread={status === 'error'} onRetry={() => { void load({ force: true }); }} />;
}
