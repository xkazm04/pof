'use client';

/** The open record's own name for the breadcrumb and the tab title, from the same read its page uses. */
import { useEffect, useMemo, useState } from 'react';
import type { FloorLore } from '@/lib/floor/types';
import type { FloorSource } from '../data/floorSource';
import type { FloorAt } from '@/lib/floor/url';
import { recordTitle } from '../l2/recordTitle';
import { plainName } from '@/lib/floor/lore/plain';
import { recordSteps, type RecordSteps } from '../lore/steps';

const LORE_RECORD = '/record';
/** A lore row opened as its own page (`cast:rivet/record`); any other lore address is a selection on the board. */
export const isLoreRecord = (at: FloorAt): boolean => at.layer === 'item' && at.key.endsWith(LORE_RECORD);

export function loreName(lore: FloorLore, kind: string, key: string): string | undefined {
  const id = key.endsWith(LORE_RECORD) ? key.slice(0, -LORE_RECORD.length) : key;
  const list = kind === 'cast' ? lore.characters : kind === 'place' ? lore.places : kind === 'faction' ? lore.factions : [];
  const name = kind === 'thread' ? lore.threads.find((x) => x.id === id)?.label : list.find((x) => x.id === id)?.name;
  return name === undefined ? undefined : plainName(name);
}

export interface OpenRecord {
  name?: string;
  /** On a full lore record: its place among the records of its kind, which `[` and `]` step through there. */
  steps: RecordSteps | null;
}

export function useOpenRecord(source: FloorSource | null, gameId: string, at: FloorAt, inLore: boolean): OpenRecord {
  const kind = at.layer === 'item' ? at.kind : null, key = at.layer === 'item' ? at.key : null;
  const [got, setGot] = useState<{ id: string; name: string } | null>(null);
  // The whole document is kept, so stepping from one lore record to the next names it in the same frame.
  const [doc, setDoc] = useState<{ gameId: string; lore: FloorLore } | null>(null);
  const id = `${gameId}/${kind}:${key}`;
  const asksLore = inLore && kind !== null;
  useEffect(() => {
    if (!source || !asksLore) return;
    let live = true;
    void source.lore(gameId).then((r) => { if (live && r.ok && r.data) setDoc({ gameId, lore: r.data }); });
    return () => { live = false; };
  }, [source, gameId, asksLore]);
  useEffect(() => {
    if (!source || inLore || kind === null || key === null) return;
    let live = true;
    void source.l2(gameId, kind, key).then((r) => { const name = r.ok && r.data ? recordTitle(r.data) : undefined; if (live && name) setGot({ id, name }); });
    return () => { live = false; };
  }, [source, gameId, kind, key, id, inLore]);
  const lore = doc?.gameId === gameId ? doc.lore : null;
  return useMemo(() => {
    if (kind === null || key === null) return { steps: null };
    if (inLore) return { name: lore ? loreName(lore, kind, key) : undefined, steps: lore && key.endsWith(LORE_RECORD) ? recordSteps(lore, kind, key) : null };
    return { name: got?.id === id ? got.name : undefined, steps: null };
  }, [kind, key, inLore, lore, got, id]);
}
