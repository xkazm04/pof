/**
 * The conformance scenes of `@pof-std/engine-render3d` against the CPU reference in Node: every step of the
 * sequence the trial harness runs on each executor in a browser (`engine-trial/harness/conformance.ts`).
 */
import { describe, expect, it } from 'vitest';
import { CONFORMANCE_SIZE, NOT_INITIALISED, buildConformanceScene } from '@pof-std/engine-render3d';
import { createCpuExecutor } from '../src/index.ts';

const INIT = { api: 'cpu', width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE } as const;

describe('cpu executor on the conformance scenes', () => {
  it('passes every step in order', async () => {
    const s = buildConformanceScene();
    const ex = createCpuExecutor();
    // 1 not-initialised
    expect(() => ex.stats()).toThrow(NOT_INITIALISED);
    expect((await ex.init(INIT)).ok).toBe(true);
    // 2 seq-gap, then seq 1 is accepted
    expect(await ex.applyResources(s.seqGap)).toMatchObject({ ok: false, reason: 'seq-gap' });
    expect(await ex.applyResources(s.resources)).toEqual({ ok: true, seq: 1 });
    // 3 unknown-id, and seq 2 is still the next one
    expect(await ex.applyResources(s.unknownRelease)).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(ex.stats().appliedResourceSeq).toBe(1);
    expect(await ex.applyResources(s.second)).toEqual({ ok: true, seq: 2 });
    // 4 bad-resource: both refused with failed, nothing changes
    const bytes = ex.stats().resourceBytes;
    expect(await ex.applyResources(s.badColour)).toMatchObject({ ok: false, reason: 'failed' });
    expect(await ex.applyResources(s.badIndex)).toMatchObject({ ok: false, reason: 'failed' });
    expect(ex.stats()).toMatchObject({ appliedResourceSeq: 2, resourceBytes: bytes });
    // 5 revision-gap
    expect(ex.applyWorld(s.revisionGap)).toEqual({ ok: false, refusal: { reason: 'revision-gap', index: 0 } });
    expect(ex.stats().appliedRevision).toBe(0);
    // 6 missing-mesh, 7 no-draw-list
    expect(ex.applyWorld(s.world)).toEqual({ ok: true, revision: 1 });
    const all = await ex.capture(s.frame);
    expect(ex.stats()).toMatchObject(s.expect.all);
    await ex.capture(s.subsetFrame);
    expect(ex.stats()).toMatchObject(s.expect.subset);
    await ex.capture(s.staleFrame);
    expect(ex.stats()).toMatchObject(s.expect.stale);
    // 8 mid-tone, 9 wide-id
    const at = (x: number, y: number) => y * all.width + x;
    const p = at(s.midTone.x, s.midTone.y);
    expect(Array.from(all.color.subarray(p * 4, p * 4 + 4))).toEqual([...s.midTone.color]);
    expect(all.entityIds[at(s.wideId.x, s.wideId.y)]).toBe(s.wideId.entityId);
    // 10 second-init, 11 destroy-then-use
    expect(await ex.init(INIT)).toEqual({ ok: false, reason: 'init-failed', detail: 'already initialised' });
    ex.destroy();
    expect(() => ex.stats()).toThrow(NOT_INITIALISED);
  });
});
