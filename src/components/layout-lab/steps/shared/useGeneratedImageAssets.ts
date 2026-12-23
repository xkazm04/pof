'use client';

import { useCallback, useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import type { GeneratedIcon } from '@/lib/visual-gen/generated-icons';
import type { GenAssetRef } from '@/lib/catalog/stepSpec';

/**
 * Pre-fetch the REAL generated 2D art for THIS step, so a gallery's candidate generator
 * (which must stay synchronous) can surface it.
 *
 * Reads `/api/visual-gen/icons?catalogId=…&step=…` — the per-step library written by
 * `scripts/gap-loop/batch-generate.mjs`, matched on the generator's own filename id. It
 * used to read the TripoSR listing and hand back `*.preview.png` MESH TURNTABLES, which
 * every 2D gallery then captioned as "Real generated asset preview" — art the step never
 * generated. Now a step only ever sees the images generated FOR it; a step with none gets
 * `[]` and the honest deterministic-swatch fallback (which says so).
 *
 * `enabled` gates the fetch so steps that aren't galleries never call it. `assets` is `[]` until
 * the fetch resolves with matches; a FAILED read says so in `error` (it is not "no art"), and
 * `retry` asks again. `loading` is true from the first render until the read has answered or failed, and
 * false when there is nothing to read (off, or no step to match): a produce waits for it (`useGenerativeStep`).
 */
export interface GeneratedAssetsRead { assets: GenAssetRef[]; loading: boolean; error: string | null; retry: () => void }

export function useGeneratedImageAssets(
  enabled: boolean,
  match?: { catalogId: string; step: string } | null,
): GeneratedAssetsRead {
  const catalogId = match?.catalogId ?? '';
  const step = match?.step ?? '';
  const key = `${catalogId}\u0000${step}`;
  // Keyed by the step it was fetched for, so switching steps NEVER shows the previous
  // step's art for a frame — the stale result is discarded during render, not by a
  // setState-in-effect reset (which cascades renders).
  const [loaded, setLoaded] = useState<{ key: string; assets: GenAssetRef[]; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled || !catalogId || !step) return;
    let live = true;
    void (async () => {
      const url = `/api/visual-gen/icons?catalogId=${encodeURIComponent(catalogId)}&step=${encodeURIComponent(step)}`;
      const res = await tryApiFetch<{ icons: GeneratedIcon[] }>(url);
      if (!live) return;
      // `tryApiFetch` only guarantees the ENVELOPE, never the payload shape: a route that
      // returns `data: []` (or any body without `icons`) used to throw a TypeError inside
      // this un-awaited async IIFE — an unhandled rejection, from a step just being opened.
      // A manifest that is not a list is simply no art.
      const icons = res.ok && Array.isArray(res.data?.icons) ? res.data.icons : [];
      setLoaded({ key, assets: icons.map((i) => ({ name: i.name, url: i.url })), error: res.ok ? null : res.error });
    })();
    return () => { live = false; };
  }, [enabled, catalogId, step, key, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const mine = loaded?.key === key ? loaded : null;
  return { assets: mine?.assets ?? EMPTY, loading: enabled && !!catalogId && !!step && !mine, error: mine?.error ?? null, retry };
}

const EMPTY: GenAssetRef[] = [];
