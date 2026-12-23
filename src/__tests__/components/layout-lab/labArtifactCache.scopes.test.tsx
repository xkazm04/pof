/**
 * The cache holds a catalog's rows twice: once for the catalog and once per opened entity, plus a small
 * verdict-only summary. A refresh of the catalog has to drop the entity copies it has just disproved, and
 * a retry must ask again only for what somebody read.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';
import type { PipelineArtifact } from '@/lib/pipeline-artifacts-db';

const { full, summary } = vi.hoisted(() => ({ full: vi.fn(), summary: vi.fn() }));
vi.mock('@/components/layout-lab/labArtifactClient', () => ({ fetchArtifactsResult: full, fetchStepSummaryResult: summary }));
import { ensureArtifacts, ensureSummary, getCachedArtifacts, getCachedSummary, invalidateArtifacts, refreshArtifacts, retryArtifacts, _resetArtifactCache } from '@/components/layout-lab/labArtifactCache';
import { useDerivedLifecycle } from '@/components/layout-lab/useDerivedLifecycle';

const row = (entityId: string, status: PipelineArtifact['status']): PipelineArtifact => ({ catalogId: 'items', entityId, step: 'Economy', data: {}, ueAssets: [], status, tier: 'L0' });
beforeEach(() => { _resetArtifactCache(); full.mockReset(); summary.mockReset(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('useDerivedLifecycle', () => {
  it('asks again when the catalog it shows has moved, and not when another one has', async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ success: true, data: [] }) }) as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);
    full.mockResolvedValue({ ok: true, data: [] });
    renderHook(() => useDerivedLifecycle('items'));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    ensureArtifacts('items'); ensureArtifacts('spells');
    await settle();
    await act(async () => { invalidateArtifacts('spells'); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => { invalidateArtifacts('items', 'e1'); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });
});
