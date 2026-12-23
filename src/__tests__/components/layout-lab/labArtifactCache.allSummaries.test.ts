/** The whole-project read is one request; each catalog keeps its own entry, error included. */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const one = vi.hoisted(() => vi.fn());
const all = vi.hoisted(() => vi.fn());
vi.mock('@/components/layout-lab/labArtifactClient', () => ({
  fetchArtifactsResult: vi.fn(async () => ({ ok: true, data: [] })),
  fetchStepSummaryResult: one,
  fetchAllStepSummariesResult: all,
}));

import { _resetArtifactCache, ensureSummaries, getCachedSummary, invalidateArtifacts } from '@/components/layout-lab/labArtifactCache';

const IDS = Array.from({ length: 12 }, (_, i) => `cat-${i}`);
const row = (entityId: string) => ({ entityId, step: 'Brief', status: 'pass', contentHash: 'h', driftHash: 'd' });
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  _resetArtifactCache();
  one.mockReset().mockResolvedValue({ ok: true, data: [row('single')] });
  all.mockReset().mockResolvedValue({ ok: true, data: { 'cat-0': { rows: [row('a')] }, 'cat-1': { error: 'unreadable row' } } });
});

describe('ensureSummaries', () => {
  it('asks once for a whole project, and never again while it is loading or loaded', async () => {
    ensureSummaries(IDS);
    ensureSummaries(IDS);
    await settle();
    ensureSummaries(IDS);
    expect(all).toHaveBeenCalledTimes(1);
    expect(one).not.toHaveBeenCalled();
  });

  it('keeps rows, an empty catalog and a failed catalog apart', async () => {
    ensureSummaries(IDS);
    await settle();
    expect(getCachedSummary('cat-0')).toMatchObject({ loaded: true, error: null, rows: [{ entityId: 'a' }] });
    expect(getCachedSummary('cat-1')).toMatchObject({ loaded: false, error: 'unreadable row', rows: [] });
    expect(getCachedSummary('cat-2')).toMatchObject({ loaded: true, error: null, rows: [] });
  });

  it('a failed read is a failure for every catalog that asked, never an empty project', async () => {
    all.mockResolvedValue({ ok: false, error: 'server down' });
    ensureSummaries(IDS);
    await settle();
    for (const id of IDS) expect(getCachedSummary(id)).toMatchObject({ loaded: false, error: 'server down' });
  });

  it('a few catalogs are read one by one: an entity view does not load the project', async () => {
    ensureSummaries(IDS.slice(0, 3));
    await settle();
    expect(all).not.toHaveBeenCalled();
    expect(one).toHaveBeenCalledTimes(3);
  });

  it('a catalog that moved while the read was in flight does not take the older answer', async () => {
    let answer: (v: unknown) => void = () => {};
    all.mockReturnValue(new Promise((r) => { answer = r; }));
    ensureSummaries(IDS);
    invalidateArtifacts('cat-0');
    ensureSummaries(IDS);
    await settle();
    answer({ ok: true, data: { 'cat-0': { rows: [row('old')] } } });
    await settle();
    expect(getCachedSummary('cat-0').rows).toEqual([row('single')]);
    expect(getCachedSummary('cat-2').loaded).toBe(true);
  });
});
