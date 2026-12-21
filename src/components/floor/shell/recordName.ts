'use client';

/** The open record's own name for the breadcrumb and the tab title, from the same read its page uses. */
import { useEffect, useState } from 'react';
import type { FloorLore } from '@/lib/floor/types';
import type { FloorSource } from '../data/floorSource';
import type { FloorAt } from '@/lib/floor/url';
import { recordTitle } from '../l2/L2Page';

const LORE_RECORD = '/record';
/** A lore row opened as its own page (`cast:rivet/record`); any other lore address is a selection on the board. */
export const isLoreRecord = (at: FloorAt): boolean => at.layer === 'item' && at.key.endsWith(LORE_RECORD);

export function loreName(lore: FloorLore, kind: string, key: string): string | undefined {
  const id = key.endsWith(LORE_RECORD) ? key.slice(0, -LORE_RECORD.length) : key;
  if (kind === 'thread') return lore.threads.find((x) => x.id === id)?.label;
  const list = kind === 'cast' ? lore.characters : kind === 'place' ? lore.places : kind === 'faction' ? lore.factions : [];
  return list.find((x) => x.id === id)?.name;
}

export function useRecordName(source: FloorSource | null, gameId: string, at: FloorAt, inLore: boolean): string | undefined {
  const kind = at.layer === 'item' ? at.kind : null, key = at.layer === 'item' ? at.key : null;
  const [got, setGot] = useState<{ id: string; name: string } | null>(null);
  const id = `${gameId}/${kind}:${key}`;
  useEffect(() => {
    if (!source || kind === null || key === null) return;
    let live = true;
    const name = inLore
      ? source.lore(gameId).then((r) => (r.ok && r.data ? loreName(r.data, kind, key) : undefined))
      : source.l2(gameId, kind, key).then((r) => (r.ok && r.data ? recordTitle(r.data) : undefined));
    void name.then((n) => { if (live && n) setGot({ id, name: n }); });
    return () => { live = false; };
  }, [source, gameId, kind, key, id, inLore]);
  return got?.id === id ? got.name : undefined;
}
