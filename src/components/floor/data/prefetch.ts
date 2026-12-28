'use client';

/**
 * Prefetch on intent (for the plan, the table and the Desk): read a room or a record, and the code that draws it, while
 * the owner is still reaching for it, so the click opens on what is already here.
 *
 *   prefetchRoom(source, gameId, room)                a plan tile, a rail entry, a Footer neighbour
 *   prefetchRecord(source, gameId, room, kind, key)   a table row, a pager arrow, a Browse entry, a link
 *   intentProps(() => prefetchRoom(...))              -> { onPointerEnter, onPointerLeave, onFocus, onPointerDown }
 *                                                        to spread on the control
 *
 * Safe to call as often as you like: a model that is held and recent costs nothing, one on its way is shared, only an
 * `apiSource`-like source (one that has `peek`) is asked, and a failed prefetch is silent (the real read reports it).
 * `intentProps` waits `INTENT_MS` of hover before reading, so sweeping over a table of rows asks for nothing.
 */
import { decodeAt, type FloorAt } from '@/lib/floor/url';
import { floorRoutes } from '@/lib/floor/routes';
import { STORY_ROOM } from '@/lib/floor/story/room';
import { RULES_ROOM } from '@/lib/game-status/ruleRoom';
import { COMBAT_ROOM } from '@/lib/floor/combat/room';
import { layerOf, loadLayer } from '../shell/layers';
import type { FloorSource } from './floorSource';

/** Hover this long is intent; less is the pointer passing by. */
export const INTENT_MS = 70;
/** The room whose L1 is the lore document, not a table. */
const LORE_ROOM = 'codex';
/** A room that shows another room's collection as one of its views (`rooms/model/story`, `MERGED_ROOMS`). */
const GUESTS: Readonly<Record<string, readonly string[]>> = { quests: ['dialogue'] };

const quiet = (...reads: (Promise<unknown> | undefined)[]) => { for (const r of reads) r?.catch(() => {}); };

export function prefetchRoom(source: FloorSource, gameId: string, room: string): void {
  if (!source.peek) return;
  void loadLayer(layerOf(room));
  if (room === LORE_ROOM) quiet(source.lore(gameId), source.l2Index(gameId));
  else if (room === STORY_ROOM) quiet(source.story(gameId));
  else if (room === COMBAT_ROOM) quiet(source.combat(gameId));
  else if (room === RULES_ROOM) quiet(source.directory?.(gameId));
  else quiet(source.l1(gameId, room), source.l2Index(gameId), ...(GUESTS[room] ?? []).map((g) => source.l1(gameId, g)));
}

export function prefetchRecord(source: FloorSource, gameId: string, room: string, kind: string, key: string): void {
  if (!source.peek) return;
  if (room === LORE_ROOM || room === STORY_ROOM || room === COMBAT_ROOM || room === RULES_ROOM) { prefetchRoom(source, gameId, room); return; }
  void loadLayer('item');
  quiet(source.l2(gameId, kind, key), source.directory?.(gameId));
}

/** Everything the place an address names will read (the shell calls it once, beside the plan, so nothing waits in line). */
export function prefetchPlace(source: FloorSource, gameId: string, at: FloorAt): void {
  if (!source.peek) return;
  if (at.layer === 'room') prefetchRoom(source, gameId, at.room);
  else if (at.layer === 'item') prefetchRecord(source, gameId, at.room, at.kind, at.key);
  else if (at.layer === 'hall') quiet(source.hall(gameId));
}

/** The models the place shows, as the routes the session cache holds them by (for `refreshFloor`). */
export function modelsOf(gameId: string, at: FloorAt): string[] {
  // The Hall's model is asked on every layer: its number stands on the plan and on the game's tab.
  const plan = [floorRoutes.l0(gameId), floorRoutes.theme(gameId), floorRoutes.hall(gameId)];
  if (at.layer === 'plan' || at.layer === 'hall') return plan;
  if (at.room === LORE_ROOM) return [...plan, floorRoutes.lore(gameId)];
  if (at.room === STORY_ROOM) return [...plan, floorRoutes.story(gameId)];
  if (at.room === COMBAT_ROOM) return [...plan, floorRoutes.combat(gameId)];
  if (at.room === RULES_ROOM) return [...plan, floorRoutes.directory(gameId)];
  const room = [floorRoutes.directory(gameId), ...[at.room, ...(GUESTS[at.room] ?? [])].map((r) => floorRoutes.l1(gameId, r))];
  return [...plan, ...room, ...(at.layer === 'item' ? [floorRoutes.l2(gameId, at.kind, at.key)] : [])];
}

/** The place the browser's address names now. */
export function placeInAddress(search: string): FloorAt {
  const at = decodeAt(new URLSearchParams(search).get('at'));
  return at.ok ? at.data : { layer: 'plan' };
}

let pending: ReturnType<typeof setTimeout> | null = null;
const cancel = () => { if (pending !== null) clearTimeout(pending); pending = null; };

export interface IntentProps { onPointerEnter: () => void; onPointerLeave: () => void; onFocus: () => void; onPointerDown: () => void }

/** Handlers for one control. One pointer has one intent: entering the next control drops the last one's timer. */
export function intentProps(run: () => void): IntentProps {
  const arm = () => { cancel(); pending = setTimeout(() => { pending = null; run(); }, INTENT_MS); };
  return { onPointerEnter: arm, onPointerLeave: cancel, onFocus: arm, onPointerDown: () => { cancel(); run(); } };
}
