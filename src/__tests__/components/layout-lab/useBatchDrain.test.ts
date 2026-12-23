// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor, cleanup } from '@testing-library/react';
import type { DrainOutcome } from '@/components/layout-lab/batchDrainModel';
import type { DrainSummary } from '@/lib/test-gate-runner/types';

const drainMock = vi.fn();
const invalidateMock = vi.fn();
vi.mock('@/components/layout-lab/labArtifactClient', () => ({
  drainCatalogGates: (...a: unknown[]) => drainMock(...a),
}));
vi.mock('@/components/layout-lab/labArtifactCache', () => ({
  invalidateArtifacts: (...a: unknown[]) => invalidateMock(...a),
}));

import { useBatchDrain, type BatchEntity } from '@/components/layout-lab/hooks/useBatchDrain';
import { useLabRunnerStore, batchRunId } from '@/components/layout-lab/labRunnerStore';
const EV = { kind: 'scenario' as const, at: '2026-01-01T00:00:00.000Z' };

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}
const okOutcome = (over: Partial<DrainSummary> = {}): DrainOutcome => ({
  kind: 'ok', summary: { ran: 0, passed: 0, failed: 0, deferred: 0, skipped: 0, screenshots: [], results: [], ...over },
});
const failResult = (entityId: string, step: string, reason: string) => ({
  job: { catalogId: 'c', entityId, step, tier: 'L3' as const },
  verdict: { status: 'fail' as const, detail: reason, evidence: EV },
});
const ents: BatchEntity[] = [{ id: 'e1', name: 'One' }, { id: 'e2', name: 'Two' }, { id: 'e3', name: 'Three' }];

beforeEach(() => { drainMock.mockReset(); invalidateMock.mockReset(); useLabRunnerStore.setState({ runs: {}, localDrain: null }); });
afterEach(cleanup);

describe('useBatchDrain — one-boot batch', () => {
  it('sends the WHOLE set in a SINGLE request (catalogId + entityIds), never one per entity', async () => {
    const d = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d.promise);

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });

    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    // ONE POST with the full id list — not three per-entity calls.
    expect(drainMock).toHaveBeenCalledWith('c', ['e1', 'e2', 'e3']);
    // While in flight, all requested entities are marked active (for the grid highlight).
    expect([...result.current.state.activeEntityIds]).toEqual(['e1', 'e2', 'e3']);
    expect(result.current.state.running).toBe(true);
    expect(result.current.state.total).toBe(3);

    await act(async () => {
      d.resolve(okOutcome({ ran: 3, passed: 2, failed: 1, results: [failResult('e2', 'Gate', 'bad')] }));
      await run;
    });

    // Still a single request after completion.
    expect(drainMock).toHaveBeenCalledTimes(1);
    expect(result.current.state.running).toBe(false);
    expect(result.current.state.activeEntityIds.size).toBe(0);
    expect([...result.current.state.doneEntityIds]).toEqual(['e1', 'e2', 'e3']);
    // Result mapping from the aggregate batch summary.
    expect(result.current.state.summary).toMatchObject({ entitiesRun: 1, passed: 2, failed: 1 });
    expect(result.current.state.summary?.fails).toEqual([{ entityId: 'e2', entityName: 'Two', step: 'Gate', reason: 'bad' }]);
    // Invalidation is NARROWED to the entities this batch drained — never the bare
    // whole-catalog form, which threw away every untouched entity's cached rows too.
    // (The entity-scoped call still drops the catalog key + summary internally, so the
    // matrix grid and the coach refetch server truth — see batchDrainInvalidation.test.)
    expect(invalidateMock).toHaveBeenCalledTimes(3);
    expect(invalidateMock.mock.calls).toEqual([['c', 'e1'], ['c', 'e2'], ['c', 'e3']]);
    expect(invalidateMock).not.toHaveBeenCalledWith('c');
  });

  it('on a 409 batch lease it retries the whole batch once, then records ALL entities locked', async () => {
    drainMock
      .mockResolvedValueOnce({ kind: 'locked' })  // initial attempt refused
      .mockResolvedValueOnce({ kind: 'locked' }); // retry still refused

    const { result } = renderHook(() => useBatchDrain('c', 0));
    await act(async () => { await result.current.start(ents); });

    expect(drainMock).toHaveBeenCalledTimes(2); // batch attempted twice (initial + one retry)
    expect(drainMock).toHaveBeenNthCalledWith(1, 'c', ['e1', 'e2', 'e3']);
    expect(drainMock).toHaveBeenNthCalledWith(2, 'c', ['e1', 'e2', 'e3']);
    // All-or-nothing: every requested entity is locked, none run.
    expect(result.current.state.summary).toMatchObject({ entitiesLocked: 3, entitiesRun: 0 });
  });

  it('a 409 that clears on retry drains the whole set in the second attempt', async () => {
    drainMock
      .mockResolvedValueOnce({ kind: 'locked' })
      .mockResolvedValueOnce(okOutcome({ ran: 2, passed: 2 }));

    const { result } = renderHook(() => useBatchDrain('c', 0));
    await act(async () => { await result.current.start(ents); });

    expect(drainMock).toHaveBeenCalledTimes(2);
    expect(result.current.state.summary).toMatchObject({ passed: 2, entitiesLocked: 0 });
  });

  it('cancel() only skips the retry (the in-flight boot is not interruptible)', async () => {
    const d1 = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d1.promise); // initial attempt; a retry must NOT happen after cancel

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));

    act(() => { result.current.cancel(); }); // cancel while the batch is in flight
    await act(async () => { d1.resolve({ kind: 'locked' }); await run; }); // it comes back locked

    // The retry is skipped because cancel was requested → still exactly one call.
    expect(drainMock).toHaveBeenCalledTimes(1);
    expect(result.current.state.running).toBe(false);
    expect(result.current.state.summary).toMatchObject({ entitiesLocked: 3 });
  });

  it('ignores a second start() while a batch is already in flight (no overlapping drains)', async () => {
    const d1 = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d1.promise).mockResolvedValue(okOutcome());

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start([{ id: 'e1', name: 'One' }]); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    act(() => { void result.current.start(ents); }); // ignored: already running
    await act(async () => { d1.resolve(okOutcome()); await run; });

    expect(drainMock).toHaveBeenCalledTimes(1);
  });
});

describe('useBatchDrain — summary lifecycle + runner-chip ownership', () => {
  it('reset() dismisses a finished summary, and the next run replaces it', async () => {
    drainMock.mockResolvedValue(okOutcome({ ran: 1, passed: 1 }));
    const { result } = renderHook(() => useBatchDrain('c', 0));

    await act(async () => { await result.current.start(ents); });
    expect(result.current.state.summary).toMatchObject({ passed: 1 });

    act(() => { result.current.reset(); });
    expect(result.current.state.summary).toBeNull();
    expect(result.current.state.total).toBe(0);
    expect(result.current.state.doneEntityIds.size).toBe(0);

    // A fresh run re-populates it from scratch (no stale carry-over).
    drainMock.mockResolvedValue(okOutcome({ ran: 2, failed: 2 }));
    await act(async () => { await result.current.start(ents); });
    expect(result.current.state.summary).toMatchObject({ passed: 0, failed: 2 });
  });

  it('reset() is ignored while a batch is still in flight (a live run cannot be dismissed)', async () => {
    const d = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d.promise);
    const { result } = renderHook(() => useBatchDrain('c', 0));

    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));

    act(() => { result.current.reset(); });
    expect(result.current.state.running).toBe(true);
    expect(result.current.state.summary).not.toBeNull();

    await act(async () => { d.resolve(okOutcome({ ran: 1, passed: 1 })); await run; });
  });

  it('publishes its scope to the runner chip and clears it when it owns the chip', async () => {
    drainMock.mockResolvedValue(okOutcome());
    const { result } = renderHook(() => useBatchDrain('c', 0));

    const d = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d.promise);
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    expect(useLabRunnerStore.getState().localDrain).toBe('c · 3 sets');

    await act(async () => { d.resolve(okOutcome()); await run; });
    expect(useLabRunnerStore.getState().localDrain).toBeNull();
  });

  it('does NOT blank the runner chip when a concurrent drain took it over mid-batch', async () => {
    const d = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d.promise);
    const { result } = renderHook(() => useBatchDrain('c', 0));

    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    expect(useLabRunnerStore.getState().localDrain).toBe('c · 3 sets');

    // A per-entity coach drain starts while the batch is in flight — its own keyed run.
    act(() => { useLabRunnerStore.getState().beginRun({ id: 'c/e9', kind: 'entity', catalogId: 'c', entityIds: ['e9'], scope: 'c/e9' }); });

    await act(async () => { d.resolve(okOutcome({ ran: 3, passed: 3 })); await run; });

    // The batch finishing must NOT clear the per-entity drain's live state — that drain is
    // still running, and blanking it would report an idle runner while UE is busy.
    expect(useLabRunnerStore.getState().localDrain).toBe('c/e9');
  });
});

describe('useBatchDrain — cancel tells the truth', () => {
  it('a cancel during the FIRST in-flight request registers immediately (before the batch resolves)', async () => {
    const d1 = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d1.promise);

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    expect(result.current.state.cancelRequested).toBe(false);

    act(() => { result.current.cancel(); });
    // THE point of this direction: the click is observable while the boot is still running.
    // Before the change `cancel()` only set a ref and the state was byte-identical.
    expect(result.current.state.cancelRequested).toBe(true);
    // …and it must NOT pretend the drain stopped — the run is still live.
    expect(result.current.state.running).toBe(true);
    expect(result.current.state.cancelEffect).toBeNull();

    await act(async () => { d1.resolve(okOutcome({ ran: 3, passed: 3 })); await run; });
    expect(result.current.state.running).toBe(false);
  });

  it("a cancel that arrives after the only attempt reports 'nothing-to-skip', not a stop", async () => {
    const d1 = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d1.promise);

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    act(() => { result.current.cancel(); });
    // The batch comes back OK — there was never a retry for the cancel to remove.
    await act(async () => { d1.resolve(okOutcome({ ran: 3, passed: 3 })); await run; });

    expect(result.current.state.cancelEffect).toBe('nothing-to-skip');
    expect(result.current.state.cancelRequested).toBe(false);
    expect(result.current.state.summary).toMatchObject({ passed: 3 });
  });

  it("a cancel that suppresses the 409 retry reports 'skipped-retry'", async () => {
    const d1 = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d1.promise);

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    act(() => { result.current.cancel(); });
    await act(async () => { d1.resolve({ kind: 'locked' }); await run; });

    expect(drainMock).toHaveBeenCalledTimes(1); // retry really was skipped
    expect(result.current.state.cancelEffect).toBe('skipped-retry');
  });

  it('a run with no cancel carries no cancel claim at all', async () => {
    drainMock.mockResolvedValue(okOutcome({ ran: 1, passed: 1 }));
    const { result } = renderHook(() => useBatchDrain('c', 0));
    await act(async () => { await result.current.start(ents); });
    expect(result.current.state.cancelEffect).toBeNull();
    expect(result.current.state.cancelRequested).toBe(false);
  });

  it('a registered cancel reaches the shared runner scope, so the ONE activity surface shows it', async () => {
    // The batch's own state is component-local `useState` — invisible to the header. The
    // published scope is the only channel out, so a cancel that never re-publishes leaves
    // the unified "what is running" chip reporting a plain drain it knows more about.
    const d1 = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d1.promise);

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    expect(useLabRunnerStore.getState().localDrain).toBe('c · 3 sets');

    act(() => { result.current.cancel(); });
    expect(useLabRunnerStore.getState().localDrain).toBe('c · 3 sets · cancel requested');

    // …and the re-publish must not orphan the chip: the run still owns it and clears it.
    await act(async () => { d1.resolve(okOutcome({ ran: 3, passed: 3 })); await run; });
    expect(useLabRunnerStore.getState().localDrain).toBeNull();
  });

  it('a cancel does NOT touch a runner scope another drain has taken over', async () => {
    const d1 = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d1.promise);

    const { result } = renderHook(() => useBatchDrain('c', 0));
    let run!: Promise<void>;
    act(() => { run = result.current.start(ents); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));
    act(() => { useLabRunnerStore.getState().beginRun({ id: 'c/e9', kind: 'entity', catalogId: 'c', entityIds: ['e9'], scope: 'c/e9' }); });

    act(() => { result.current.cancel(); });
    expect(result.current.state.cancelRequested).toBe(true);   // the click registers on the batch run
    expect(useLabRunnerStore.getState().runs['c/e9'].cancelRequested).toBe(false); // never on another drain

    await act(async () => { d1.resolve(okOutcome()); await run; });
    expect(useLabRunnerStore.getState().localDrain).toBe('c/e9');
  });

  it('cancel() outside a live run is a no-op (a stale summary cannot grow a cancel note)', async () => {
    drainMock.mockResolvedValue(okOutcome({ ran: 1, passed: 1 }));
    const { result } = renderHook(() => useBatchDrain('c', 0));
    await act(async () => { await result.current.start(ents); });

    act(() => { result.current.cancel(); });
    expect(result.current.state.cancelRequested).toBe(false);
    expect(result.current.state.cancelEffect).toBeNull();
  });
});

describe('useBatchDrain — the run is the lab\'s, not the Matrix panel\'s', () => {
  const two: BatchEntity[] = [{ id: 'e1', name: 'One' }, { id: 'e2', name: 'Two' }];

  it('survives the hook unmounting mid-run: the store records the result and a remount reads it', async () => {
    const d = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d.promise);
    const first = renderHook(() => useBatchDrain('items', 0));
    let run!: Promise<void>;
    act(() => { run = first.result.current.start(two); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));

    first.unmount(); // the operator left the Matrix view
    await act(async () => {
      d.resolve(okOutcome({ ran: 2, passed: 1, failed: 1, results: [failResult('e2', 'Gate', 'bad')] }));
      await run;
    });

    const stored = useLabRunnerStore.getState().runs[batchRunId('items')];
    expect(stored.phase).toBe('done');
    expect(stored.summary?.failed).toBe(1);

    const again = renderHook(() => useBatchDrain('items', 0)); // back on the Matrix
    expect(again.result.current.state.summary).toMatchObject({ passed: 1, failed: 1 });
    expect(again.result.current.state.summary?.fails).toEqual([{ entityId: 'e2', entityName: 'Two', step: 'Gate', reason: 'bad' }]);
    expect(again.result.current.state.running).toBe(false);
  });

  it('a catalog switch shows the NEW catalog\'s own drain state, never the old run', async () => {
    const d = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d.promise);
    const { result, rerender } = renderHook(({ c }) => useBatchDrain(c, 0), { initialProps: { c: 'items' } });
    let run!: Promise<void>;
    act(() => { run = result.current.start(two); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));

    rerender({ c: 'spellbook' });
    expect(result.current.state.running).toBe(false);
    expect(result.current.state.summary).toBeNull();
    expect(result.current.state.activeEntityIds.size).toBe(0);
    expect(result.current.state.catalogId).toBe('spellbook');

    rerender({ c: 'items' });
    expect(result.current.state.running).toBe(true);
    expect([...result.current.state.activeEntityIds]).toEqual(['e1', 'e2']);
    expect(result.current.state.catalogId).toBe('items');

    await act(async () => { d.resolve(okOutcome()); await run; });
  });

  it('a Drain on catalog B starts while catalog A is still running (no silent ignore)', async () => {
    const d = deferred<DrainOutcome>();
    drainMock.mockReturnValueOnce(d.promise).mockResolvedValueOnce(okOutcome({ ran: 1, passed: 1 }));
    const a = renderHook(() => useBatchDrain('items', 0));
    const b = renderHook(() => useBatchDrain('spellbook', 0));
    let run!: Promise<void>;
    act(() => { run = a.result.current.start(two); });
    await waitFor(() => expect(drainMock).toHaveBeenCalledTimes(1));

    await act(async () => { await b.result.current.start([{ id: 's1', name: 'S' }]); });
    expect(drainMock).toHaveBeenNthCalledWith(2, 'spellbook', ['s1']);
    expect(b.result.current.state.summary).toMatchObject({ passed: 1 });
    expect(a.result.current.state.running).toBe(true);

    await act(async () => { d.resolve(okOutcome()); await run; });
  });

  it('dismissRun(<items run id>) clears what useBatchDrain(\'items\') reads', async () => {
    drainMock.mockResolvedValue(okOutcome({ ran: 2, passed: 1, failed: 1 }));
    const { result } = renderHook(() => useBatchDrain('items', 0));
    await act(async () => { await result.current.start(two); });
    expect(result.current.state.summary).not.toBeNull();

    act(() => { useLabRunnerStore.getState().dismissRun(batchRunId('items')); });
    expect(result.current.state.summary).toBeNull();
  });
});
