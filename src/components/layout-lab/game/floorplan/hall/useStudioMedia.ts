'use client';

/**
 * The Studio's pictures for the hall (`GET /api/games/<id>/studio/media`, `pof.studio-media/1`): per dimension the
 * picked variant or the live round's variants. One read per game and status version, shared by every hall part that
 * asks (a module cache keyed by game, so the drafts, the headline and the charter do not each fetch), read again when
 * the status snapshot changes (its `asOf` moves on every re-read, which the status stream drives) or on `refetch()`.
 * Loading and every failure read as "no media" (`{}`): the hall then shows its text alone, silently.
 * Imports wire TYPES only: `@/lib/decision-studio/media` is server code.
 */
import { useCallback, useSyncExternalStore } from 'react';
import type { DimensionMedia, StudioMedia } from '@/lib/decision-studio/media';
import { decideUrls } from '@/components/decide/api';
import { tryApiFetch } from '@/lib/api-utils';
import { useSuspendableEffect } from '@/hooks/useSuspend';

export type MediaMap = Record<string, DimensionMedia>;

/** Client twin of `STUDIO_MEDIA_FORMAT`. */
const FORMAT = 'pof.studio-media/1';
const EMPTY: MediaMap = Object.freeze({}) as MediaMap;

const settled = new Map<string, { key: string; dims: MediaMap }>();
const loading = new Map<string, string>();
const bumps = new Map<string, number>();
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

function isMedia(v: unknown, gameId: string): v is StudioMedia {
  const m = v as Partial<StudioMedia> | null;
  return !!m && m.format === FORMAT && m.gameId === gameId && !!m.dimensions && typeof m.dimensions === 'object' && !Array.isArray(m.dimensions);
}

function load(gameId: string, key: string) {
  if (settled.get(gameId)?.key === key || loading.get(gameId) === key) return;
  loading.set(gameId, key);
  void tryApiFetch<unknown>(decideUrls.media(gameId), { cache: 'no-store' }).then((r) => {
    if (loading.get(gameId) !== key) return; // a newer read took over
    loading.delete(gameId);
    settled.set(gameId, { key, dims: r.ok && isMedia(r.data, gameId) ? r.data.dimensions : EMPTY });
    notify();
  });
}

/** Tests only: forget every read. */
export function resetStudioMedia() {
  settled.clear(); loading.clear(); bumps.clear();
}

export function useStudioMedia(gameId: string, version: string): { media: MediaMap; refetch: () => void } {
  const bump = useSyncExternalStore(subscribe, () => bumps.get(gameId) ?? 0, () => 0);
  const media = useSyncExternalStore(subscribe, () => settled.get(gameId)?.dims ?? EMPTY, () => EMPTY);
  const key = `${version}#${bump}`;
  useSuspendableEffect(() => { load(gameId, key); }, [gameId, key]);
  const refetch = useCallback(() => { bumps.set(gameId, (bumps.get(gameId) ?? 0) + 1); notify(); }, [gameId]);
  return { media, refetch };
}
