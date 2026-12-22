'use client';

/** What the economy and achievement pages share: the room a record stands in, and a JSON value as text. */
import { useEffect, useState } from 'react';
import type { FloorL1, JsonValue } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';

export type Rec = Record<string, JsonValue>;
export const text = (v: JsonValue | undefined): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? v.toLocaleString('en-US') : undefined);
export const num = (v: JsonValue | undefined): number | undefined => (typeof v === 'number' ? v : undefined);
export const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** Said where a page would show what stands beside its record, when the room's list never arrived. */
export const ROOM_UNREAD = 'Its room could not be read, so what stands beside it is left out here. Nothing was changed.';

/**
 * The room's collection: what the session already holds is there in the first frame, and stays when a refresh fails.
 * `failed`: it was asked for and there is nothing to show, which a page says instead of looking finished.
 */
export function useRoom(ctx: DeskContext, room: string): { room: FloorL1 | null; failed: boolean } {
  const [l1, setL1] = useState<{ room: string; data: FloorL1 | null; failed: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    ctx.source.l1(ctx.gameId, room).then((r) => {
      if (live) setL1((was) => (r.ok ? { room, data: r.data, failed: false } : was?.room === room && was.data ? was : { room, data: null, failed: true }));
    });
    return () => { live = false; };
  }, [ctx.source, ctx.gameId, room]);
  const read = l1?.room === room ? l1 : null;
  const data = read && !read.failed ? read.data : ctx.source.peek?.l1(ctx.gameId, room) ?? null;
  return { room: data, failed: !!read?.failed && !data };
}

/** How a flow of money changes with the player's level, as a sentence; nothing when the record does not say. */
export function growthWords(r: Rec): string | undefined {
  const [by, from] = [num(r.levelScaling), num(r.minLevel)];
  const parts = [from !== undefined ? `starts at level ${from}` : '', by === 0 ? 'does not grow with the level' : by !== undefined ? `grows by ${by} gold with each level` : ''].filter(Boolean);
  return parts.length ? `It ${parts.join(' and ')}.` : undefined;
}
