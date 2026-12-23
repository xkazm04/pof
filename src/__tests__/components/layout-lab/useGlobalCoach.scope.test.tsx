/**
 * The coach's first-paint fan-out is scoped to the ACTIVE game's catalogs: a catalog the game
 * does not show is neither fetched nor allowed to hold the Do-next row on its loading state.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { Result } from '@/types/result';

const fetchArtifactsResult = vi.fn();
const fetchStepSummaryResult = vi.fn();
const fetchAllStepSummariesResult = vi.fn();
vi.mock('@/components/layout-lab/labArtifactClient', () => ({
  fetchArtifactsResult: (...a: unknown[]) => fetchArtifactsResult(...a),
  fetchStepSummaryResult: (...a: unknown[]) => fetchStepSummaryResult(...a),
  fetchAllStepSummariesResult: () => fetchAllStepSummariesResult(),
}));
vi.mock('@/components/layout-lab/hooks/useStepJudgeVerdicts', () => ({
  useAllJudgeVerdicts: () => [],
  useCatalogJudgeVerdicts: () => [],
  useStepJudgeVerdicts: () => [],
  invalidateJudgeVerdicts: () => {},
  JUDGE_VERDICT_CACHE_TTL_MS: 60_000,
}));
vi.mock('@/components/layout-lab/catalogManifest', () => ({
  resolveCatalogSteps: () => ['A'],
  catalogManifest: () => ({ bespoke: false }),
}));

import { useGlobalCoach, _resetGlobalCoachCache } from '@/components/layout-lab/hooks/useGlobalCoach';
import { _resetArtifactCache, getCachedSummary } from '@/components/layout-lab/labArtifactCache';
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';
import { scopeCatalogIds } from '@/lib/games/scope';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useCatalogStore } from '@/stores/catalogStore';
import { useLabPipelineStore } from '@/components/layout-lab/labPipelineStore';

const ALL = CATALOG_SECTIONS.map((s) => s.catalogId);

beforeEach(() => {
  _resetArtifactCache();
  _resetGlobalCoachCache();
  fetchArtifactsResult.mockReset();
  fetchStepSummaryResult.mockReset();
  fetchAllStepSummariesResult.mockReset();
  useLabPipelineStore.setState({ byEntity: {} });
  useCatalogStore.setState({ entitiesByCatalog: {} } as never);
});
afterEach(() => {
  cleanup();
  useActiveGameStore.setState({ gameId: 'pof' } as never);
});

describe('useGlobalCoach under a scoped game', () => {
  it('one read settles the visible catalogs, and an out-of-scope one that failed is not reported', async () => {
    useActiveGameStore.setState({ gameId: 'gtai', showAllPipelines: false } as never);
    const visible = new Set(scopeCatalogIds('gtai', ALL, false).visible);
    expect(visible.size).toBeLessThan(ALL.length); // the scenario only exists if gtai hides some
    const hidden = ALL.find((c) => !visible.has(c))!;
    fetchAllStepSummariesResult.mockResolvedValue({ ok: true, data: { [hidden]: { error: 'unreadable' } } });

    const { result } = renderHook(() => useGlobalCoach());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchAllStepSummariesResult).toHaveBeenCalledTimes(1);
    expect(fetchStepSummaryResult).not.toHaveBeenCalled();
    expect(result.current.failedCatalogs).toEqual([]);
    expect(getCachedSummary(hidden).loaded || getCachedSummary(hidden).error).toBeFalsy();
  });

  it('PoF (everything visible) still reads every catalog', async () => {
    useActiveGameStore.setState({ gameId: 'pof' } as never);
    fetchAllStepSummariesResult.mockResolvedValue({ ok: true, data: {} });
    const { result } = renderHook(() => useGlobalCoach());
    await waitFor(() => expect(result.current.loading).toBe(false));
    for (const c of scopeCatalogIds('pof', ALL, false).visible) expect(getCachedSummary(c).loaded).toBe(true);
  });
});
