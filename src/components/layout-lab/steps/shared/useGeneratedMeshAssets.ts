'use client';

import { useCallback, useEffect, useState } from 'react';
import { tryApiFetch } from '@/lib/api-utils';
import { GENERATED_ASSETS_ENDPOINT, meshSlug, type GeneratedAsset } from '@/lib/visual-gen/generated-assets';
import type { GenAssetRef } from '@/lib/catalog/stepSpec';
import type { GeneratedAssetsRead } from './useGeneratedImageAssets';

/**
 * Pre-fetch the manifest of real generated `.glb` meshes for a 3D gallery step, so a
 * `GenCandidatesSpec.build` (which must stay synchronous) can surface real meshes.
 *
 * Reuses the read-only `/api/visual-gen/assets` route (no new endpoint): every entry it
 * lists is a served `.glb` from one of the whitelisted `generated/` provider dirs —
 * TripoSR, Tripo3D cloud, Hunyuan3D, mesh-finish, pipeline meshes. (It listed only
 * `generated/triposr` before, which is why this step fell back to its swatch on a machine
 * holding dozens of real cloud meshes.) Unlike the 2D image hook we keep ALL of them (a
 * mesh needn't have a sibling preview PNG) and carry each asset's `.glb` serving `url`,
 * which names its dir. `meshGalleryCandidates` puts that url in `payload.glbUrl` so
 * selecting a candidate renders the real mesh in the interactive GlbViewer.
 *
 * The name keeps its provider tag so two same-named meshes from different providers are
 * distinguishable in the gallery caption, and a retry attempt (`_a2`) reads as one. Each
 * ref is stamped with `slug` — the artifact identity its RAW basename encodes (`meshSlug`,
 * the icon library's rule, retry suffix dropped) — because this manifest is every mesh on
 * disk: `meshGalleryCandidates` slots only the refs whose slug re-encodes its own step.
 *
 * When the dir is empty the route returns `{ assets: [] }`, so this resolves to `[]`
 * and the generator falls back to the honest deterministic swatch (no fake 3D preview).
 *
 * `enabled` gates the fetch so steps that don't request 3D assets never call it.
 */
export function useGeneratedMeshAssets(enabled: boolean): GeneratedAssetsRead {
  const [assets, setAssets] = useState<GenAssetRef[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [answered, setAnswered] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    void (async () => {
      const res = await tryApiFetch<{ assets: GeneratedAsset[] }>(GENERATED_ASSETS_ENDPOINT);
      if (!live) return;
      setAnswered(true);
      setError(res.ok ? null : res.error); // a failed read is not "no meshes": the gallery says so
      if (!res.ok) return;
      // `tryApiFetch` guarantees the envelope, never the payload: a body without an `assets`
      // list threw inside this un-awaited IIFE. Same rule as `useGeneratedImageAssets`.
      const listed = Array.isArray(res.data?.assets) ? res.data.assets : [];
      setAssets(
        listed.map((a) => ({
          name: `${a.name.replace(/\.glb$/i, '')} · ${a.provider ?? 'unknown source'}`,
          url: a.url,
          slug: meshSlug(a.name),
        })),
      );
    })();
    return () => { live = false; };
  }, [enabled, attempt]);

  return { assets, loading: enabled && !answered, error, retry: useCallback(() => setAttempt((n) => n + 1), []) };
}
