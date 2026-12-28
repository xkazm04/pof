'use client';

/**
 * L1 room page: the rail (back to the plan, "You are here", the wing's rooms, Graphics) beside the room's workspace
 * (`RoomBody`). The shell renders it
 * for `at = { layer: 'room', room }` (the lore room renders `LoreBoard` instead); a merged room (`dialogue`) opens
 * as its host (`quests`) on its Dialogue lines view.
 *
 * Optional props this package added (the seam's required props are unchanged): `onRoom` (rail, locator, `[ ]`),
 * `onHall` (the locator's hall), `onFind` (an empty room's "Find another area"), `theme` (the theme the shell has
 * switched on; `null` = the owner switched the game theme off; absent = the game's own theme from the source), and
 * `gameTitle` (the Sources sheet heading).
 */
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import type { PofTheme } from '@pof-std/contracts';
import type { FloorSource } from '../data/floorSource';
import { intentProps, prefetchPlace, prefetchRecord } from '../data/prefetch';
import { useCombatTest } from '../combat/useCombatTest';
import { SurfaceBoundary } from '../shared/SurfaceBoundary';
import { mediaKind } from '@/lib/floor/mediaKind';
import { artResolver, variantFor } from '../plan/symbols';
import { listOwner, readPlace } from './model/listUrl';
import { doorsOf, type RoomDoor } from './model/doors';
import { neighbour, roomPlan, wingLabel, wingRooms } from './model/rail';
import { EmptyRoom } from './EmptyRoom';
import { RoomBody } from './RoomBody';
import { RoomRail } from './rail/RoomRail';
import { useHint } from './parts/useHint';
import { useRoomData } from './useRoomData';
import { useRoomKeys } from './useRoomKeys';
import type { StripHandle } from './mast/CoverageStrip';
import { roomTroubles } from './troubles/roomTroubles';
import { TroubleBand } from './troubles/TroubleBand';
import { plainNote } from './roomFacts';
import { SlowRead } from '../shell/SlowRead';
import controls from './punchcard/controls.module.css';
import s from './room.module.css';

/** The width of a video's still where no width is asked for. */
const STILL_W = 384;

export interface RoomPageProps {
  source: FloorSource;
  gameId: string;
  room: string;
  onOpen: (room: string, kind: string, key: string) => void;
  onBack: () => void;
  onRoom?: (room: string, opts?: { replace?: boolean }) => void;
  onHall?: () => void;
  onFind?: () => void;
  theme?: PofTheme | null;
  gameTitle?: string;
}

/** The list the address carries, or the one a record was opened from. */
function namedList(): string | null {
  if (typeof window === 'undefined') return null;
  const at = listOwner(window.location.search);
  return at ?? (readPlace(window.history.state, 'dialogue') ? 'dialogue' : null);
}

export default function RoomPage({ source, gameId, room, onOpen, onBack, onRoom, onHall, onFind, theme, gameTitle }: RoomPageProps) {
  const root = useRef<HTMLElement>(null);
  const hint = useHint();
  const [attempt, setAttempt] = useState(0);
  const load = useRoomData(source, gameId, room, theme, attempt);
  const data = load.status === 'ready' ? load.data : null;
  const [view, setView] = useState<{ room: string; v: 'records' | 'lines' } | null>(null);
  /** The address (or the way back) names the room's second list. */
  const [guestNamed] = useState(namedList);

  const failed = load.status === 'error' ? load.error : data?.failed ?? null;
  const l0 = data?.l0 ?? null;
  const themeOn = data?.theme ?? null;
  const rp = useMemo(() => (l0 ? roomPlan(l0) : null), [l0]);
  const art = useMemo(() => artResolver(themeOn, (path) => source.mediaUrl(gameId, path)), [themeOn, source, gameId]);
  const shown = data?.room ?? room;
  const sum = rp?.sums.find((x) => x.id === shown) ?? null;
  const group = sum?.group ?? null;
  const siblings = rp && group ? wingRooms(rp, group) : [];
  const wing = group ? wingLabel(l0, group) : data?.collection?.synthetic ? 'Synthetic' : '';
  const symbol = sum ? art(sum.symbol, variantFor(sum.state)) : null;
  // Read once the room itself is there, so no room waits for it; the source keeps the answer for the next one.
  const test = useCombatTest(source, gameId, Boolean(data));
  const doors = useMemo(() => doorsOf(l0, gameId, shown, test), [l0, gameId, shown, test]);
  const doorIntent = useCallback((at: NonNullable<RoomDoor['at']>) => intentProps(() => prefetchPlace(source, gameId, at)), [source, gameId]);
  const step = (dir: 1 | -1) => {
    const n = neighbour(siblings, shown, dir);
    return n && onRoom ? () => onRoom(n.id, { replace: true }) : undefined;
  };
  const lines = view?.room === shown ? view.v : data?.guest && (data.openedAsGuest || guestNamed === data.guest.node) ? 'lines' : 'records';
  // A room draws pictures only: a video asked for without a size would arrive whole.
  const mediaUrl = useCallback((path: string, w = mediaKind(path) === 'video' ? STILL_W : undefined) => source.mediaUrl(gameId, path, w ? { w } : undefined), [source, gameId]);
  const onIntent = useCallback((to: { kind: string; key: string } | null) => {
    if (to) intentProps(() => prefetchRecord(source, gameId, shown, to.kind, to.key)).onPointerEnter();
    else intentProps(() => undefined).onPointerLeave();
  }, [source, gameId, shown]);
  const openRecord = useCallback((kind: string, key: string) => onOpen(shown, kind, key), [onOpen, shown]);
  const c = data?.collection;
  const body = Boolean(c && (c.rows.length || c.facts?.length || c.lists?.length || c.cards?.length || c.checks));
  const troubles = roomTroubles({
    gameId, room: shown, l0, sum, sums: rp?.sums ?? [], hall: data?.hall ?? null, collections: [data?.collection ?? null, data?.guest ?? null],
    linkOf: (node, id) => data?.index[node]?.[id]?.[0] ?? null,
  });

  return (
    <section
      ref={root}
      className={s.room}
      data-testid="floor-room"
      data-room={shown}
      aria-label={sum?.label ?? data?.collection?.title ?? room}
      onPointerMove={hint.onPointerMove}
      onPointerLeave={hint.onPointerLeave}
      onPointerDown={hint.onPointerDown}
      onFocus={hint.onFocus}
      onBlur={hint.onBlur}
    >
      <div className={s.shell} data-role="l1-frame">
        <RoomRail
          current={shown} group={group} wing={wing} rooms={siblings} plan={rp?.plan ?? null} art={art}
          graphics={Boolean(data?.graphics) && !data?.collection?.synthetic} onBack={onBack} onRoom={onRoom} onHall={onHall}
          onGraphics={() => onOpen(shown, 'graphics', '_game')} doors={doors} doorIntent={doorIntent}
        />
        <div className={s.main} tabIndex={-1}>
          {load.status === 'loading' && <p className={s.status} role="status">Opening the room…</p>}
          {load.status === 'loading' && <SlowRead what={room} />}
          {failed && (
            <div className={s.status} role="alert">
              <p>{`This room could not be read: ${failed}`}</p>
              <button type="button" className={controls.quiet} onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            </div>
          )}
          {!body && <RoomKeysOnly root={root} back={onBack} prev={step(-1)} next={step(1)} />}
          {data && !data.failed && (body && data.collection ? (
            <SurfaceBoundary key={attempt} of={data} what="This room" name={sum?.label ?? data.collection.title} backTitle="Floor Plan" onBack={onBack} onRetry={() => setAttempt((n) => n + 1)}>
              <RoomBody
                key={`${gameId}/${shown}/${lines}`}
                rootRef={root} gameId={gameId} gameTitle={gameTitle ?? data.l0?.meta.title ?? gameId} room={shown}
                home={data.collection} dialogue={data.guest} voice={data.voice} view={lines} onView={(v) => setView({ room: shown, v })}
                index={data.index} sum={sum} wing={wing} group={group} symbol={symbol} hint={hint.api} mediaUrl={mediaUrl}
                onOpen={openRecord} onIntent={onIntent} onBack={onBack} onPrev={step(-1)} onNext={step(1)} troubles={troubles}
              />
            </SurfaceBoundary>
          ) : (
            <EmptyRoom
              band={<TroubleBand gameId={gameId} items={troubles.items} />} damaged={Boolean(sum?.area.damage)}
              room={room} gameId={gameId} absent={Boolean(l0) && !sum && !data.collection}
              group={group} eyebrow={sum ? `${wing} wing \u00B7 ${sum.honest.word}` : wing} title={sum?.label ?? data.collection?.title ?? room}
              state={sum?.state ?? null} note={plainNote(sum?.note)} symbol={symbol} onFind={onFind}
            />
          ))}
        </div>
      </div>
      {hint.node}
    </section>
  );
}

/** Esc and `[ ]` while the room has no workspace (loading, unreadable, or an honest empty room). */
function RoomKeysOnly({ root, back, prev, next }: { root: RefObject<HTMLElement | null>; back: () => void; prev?: () => void; next?: () => void }) {
  const strip = useRef<StripHandle>(null);
  const search = useRef<HTMLInputElement>(null);
  useRoomKeys({ root, strip, search, sheetOpen: false, closeSheet: () => undefined, query: () => '', clearQuery: () => undefined, back, prev, next });
  return null;
}
