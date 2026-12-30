'use client';

/**
 * `/`: the Floor Plan of the game the address names, or of the one opened last. The plan opens at once, before the list
 * of games has arrived; the list then only speaks up when there is nothing to open: no game yet, a game this Poof does
 * not know, or one whose folder cannot be read. A missing database is said before any of that. A page opened at another
 * address than `localhost` first asks whether this device was let in; one that was not gets the way to ask, and nothing
 * of any game.
 */
import { useEffect } from 'react';
import FloorApp from '../FloorApp';
import { FloorBoot } from '../shell/Boot';
import { chooseGame, useCurrentGame } from '../shell/currentGame';
import { DeviceGate } from '../shell/devices/DeviceGate';
import { useDeviceMe, useLocalName } from '../shell/devices/client';
import { sampleAsked } from '../shell/sample';
import { useGamesList } from '@/stores/gamesListStore';
import { useCopies } from '../shell/copies/client';
import { HomeMissing } from './HomeMissing';
import { HomeNotice } from './HomeNotice';

export function FloorHome() {
  const named = useCurrentGame();
  const { status, games, load } = useGamesList();
  const elsewhere = !useLocalName();
  const { me, asked, reread } = useDeviceMe(elsewhere);
  const listed = status === 'ok';
  // Nobody named a game: the first one that can be read, else the first.
  const id = named ?? (listed && named === null ? (games.find((g) => !g.problem) ?? games[0])?.id ?? null : null);
  const game = games.find((g) => g.id === id);
  // A copied address always names its game; only a game that is in the list is remembered.
  const known = game?.id;
  useEffect(() => { if (known) chooseGame(known); }, [known]);
  // No game of the owner's own in the list: ask whether the file that held them is gone.
  const none = listed && !games.some((g) => !g.builtIn);
  const copies = useCopies(none);
  if (none && copies.status?.missing) return <HomeMissing copies={copies} />;

  if (me && !me.here && !me.canAct) return <DeviceGate onAllowed={() => { void load({ force: true }).then(reread); }} />;
  if (named === undefined || (elsewhere && !asked) || (!id && !listed && status !== 'error')) return <FloorBoot />;
  // Sample data belongs to no game of this Poof, so its game need not be in the list.
  if (id && (!listed || (game && !game.problem) || sampleAsked())) return <FloorApp gameId={id} title={game?.title ?? ''} />;
  return <HomeNotice asked={id} game={game} games={games} unread={status === 'error'} onRetry={() => { void load({ force: true }); }} />;
}
