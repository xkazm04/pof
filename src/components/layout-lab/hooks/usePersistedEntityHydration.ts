'use client';

import { useEffect } from 'react';
import { create } from 'zustand';
import { tryApiFetch } from '@/lib/api-utils';
import { logger } from '@/lib/logger';
import { useCatalogStore } from '@/stores/catalogStore';
import type { PersistedRow } from '@/lib/catalog/persistedHydration';

/** A row the merge can read: string ids and an entity object. */
function isPersistedRow(r: unknown): r is PersistedRow {
  if (!r || typeof r !== 'object') return false;
  const o = r as Record<string, unknown>;
  return typeof o.catalogId === 'string' && typeof o.entityId === 'string' && !!o.entity && typeof o.entity === 'object';
}

/** The last read's outcome. `error` set: the lists may lack every saved entity (`SavedEntitiesNotice` says so). */
export const usePersistedEntityRead = create<{ error: string | null }>(() => ({ error: null }));

/** Read the saved entities and merge them. `isLive` false (the reader unmounted) drops the answer. Also the Retry. */
export async function readPersistedEntities(isLive: () => boolean = () => true): Promise<void> {
  const res = await tryApiFetch<{ entities: PersistedRow[] }>('/api/catalog-entities?all=1');
  if (!isLive()) return;
  if (!res.ok) {
    logger.warn(`catalog-entities hydration failed: ${res.error}`);
    usePersistedEntityRead.setState({ error: res.error });
    return;
  }
  // A SUCCESS envelope can still carry the wrong shape (another server on the port, an older
  // API, a test double). Trusting it threw an unhandled rejection from the merge; the contract
  // below is "say so and leave the cache as it was", so the shape is checked, not assumed.
  const rows = (res.data as { entities?: unknown } | null)?.entities;
  if (!Array.isArray(rows)) {
    logger.warn(`catalog-entities hydration: expected { entities: [] }, got ${JSON.stringify(res.data)?.slice(0, 120)} — cache left unchanged`);
    usePersistedEntityRead.setState({ error: 'the server sent an answer without a list' });
    return;
  }
  // …and so is each ROW: one null / id-less record used to throw inside the merge, an
  // unhandled rejection that discarded every good row beside it.
  const valid = rows.filter(isPersistedRow);
  if (valid.length < rows.length) {
    logger.warn(`catalog-entities hydration: ${rows.length - valid.length} malformed row(s) dropped (need catalogId, entityId, entity)`);
  }
  const { shadowed } = useCatalogStore.getState().hydratePersisted(valid);
  if (shadowed.length) {
    logger.warn(`catalog-entities: ${shadowed.length} persisted row(s) collide with code seeds and are not shown: ${shadowed.join(', ')}`);
  }
  usePersistedEntityRead.setState({ error: null });
}

/**
 * Load every server-persisted catalog entity into the lab once, on mount.
 *
 * Before this, nothing read `catalog_entities` back: a persisted entity was resolvable by
 * every server gate and absent from the tree. That included other sessions' one-shot drafts
 * and every ingested reference entity (`source: 'ingest'`), which is what the `/diablo` loop's
 * human gate reviews. A failed fetch leaves the cache as it was — the tree then shows what it
 * showed before, never an emptied list — and is stated beside the tree and in the Matrix.
 */
export function usePersistedEntityHydration(): void {
  useEffect(() => {
    let live = true;
    void readPersistedEntities(() => live);
    return () => { live = false; };
  }, []);
}
