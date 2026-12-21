'use client';

/** What the economy and achievement pages share: the room a record stands in, and a JSON value as text. */
import { useEffect, useState } from 'react';
import type { FloorL1, JsonValue } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';

export type Rec = Record<string, JsonValue>;
export const text = (v: JsonValue | undefined): string | undefined => (typeof v === 'string' && v ? v : typeof v === 'number' ? v.toLocaleString('en-US') : undefined);
export const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The room's collection: what the session already holds is there in the first frame. */
export function useRoom(ctx: DeskContext, room: string): FloorL1 | null {
  const [l1, setL1] = useState<{ room: string; data: FloorL1 | null } | null>(null);
  useEffect(() => {
    let live = true;
    ctx.source.l1(ctx.gameId, room).then((r) => { if (live) setL1({ room, data: r.ok ? r.data : null }); });
    return () => { live = false; };
  }, [ctx.source, ctx.gameId, room]);
  return l1?.room === room ? l1.data : ctx.source.peek?.l1(ctx.gameId, room) ?? null;
}
