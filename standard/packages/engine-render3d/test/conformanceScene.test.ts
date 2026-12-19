/**
 * The conformance scenes are what they say, checked with the boundary's own rules (no executor here; the CPU
 * executor runs the whole sequence in `engine-exec-cpu/test/conformance.test.ts`).
 */
import { describe, expect, it } from 'vitest';
import {
  CONFORMANCE_SIZE, MID_TONE, WIDE_ID, buildConformanceScene, createRenderWorld, createResourceLedger, decodeFrame, encodeBatch,
  encodeFrame, encodeResources, planDraw,
} from '../src/index.ts';
import { screenAreas } from './winding.ts';

describe('conformance scenes', () => {
  it('each resource batch meets or breaks the rule it is named for', () => {
    const s = buildConformanceScene();
    const l = createResourceLedger();
    const none = { mesh: [], material: [], texture: [] };
    expect(l.check(s.seqGap, none)).toMatchObject({ ok: false, reason: 'seq-gap' });
    expect(l.check(s.resources, none).ok).toBe(true);
    l.commit(s.resources);
    const held = { mesh: [1], material: [1, 2], texture: [] };
    expect(l.check(s.unknownRelease, held)).toMatchObject({ ok: false, reason: 'unknown-id' });
    expect(l.check(s.second, held).ok).toBe(true);
    l.commit(s.second);
    expect(l.check(s.badColour, held)).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/baseColor/) });
    expect(l.check(s.badIndex, held)).toMatchObject({ ok: false, reason: 'failed', detail: expect.stringMatching(/vertex count/) });
    // The bad colour cannot even be encoded; the bad index can, so the kernel must refuse it itself.
    expect(() => encodeResources(s.badColour)).toThrow(RangeError);
    expect(() => encodeResources(s.badIndex)).not.toThrow();
  });

  it('the world refuses the gap, applies revision 1, and plans what the steps expect', () => {
    const s = buildConformanceScene();
    const w = createRenderWorld(16);
    expect(w.apply(s.revisionGap)).toEqual({ ok: false, refusal: { reason: 'revision-gap', index: 0 } });
    expect(w.revision()).toBe(0);
    expect(w.apply(s.world)).toEqual({ ok: true, revision: 1 });
    expect(() => encodeBatch(s.world)).not.toThrow();
    const meshOf = (id: number) => (id === 1 ? { mesh: 'quad', lods: 1, parts: 1 } : undefined);
    const materialOf = (id: number) => (id === 1 || id === 2 ? { material: id, ready: true } : undefined);
    const plan = (f: typeof s.frame) => {
      const p = planDraw(w.view(), f, meshOf, materialOf);
      return { instances: p.instances, skippedInstances: p.skipped, drawCalls: p.groups.length, ignoredHandles: p.ignored };
    };
    expect(plan(s.frame)).toEqual(s.expect.all);
    expect(plan(s.subsetFrame)).toEqual(s.expect.subset);
    expect(plan(s.staleFrame)).toEqual(s.expect.stale);
    expect(s.expect.stale.ignoredHandles).toBe(1);
    expect(s.wideId.entityId).toBe(WIDE_ID);
    expect(WIDE_ID).toBeGreaterThan(2 ** 24);
    const mat = s.resources.commands.find((c) => c.op === 'createMaterial' && c.id === 1);
    expect(mat?.op === 'createMaterial' && mat.baseColor).toEqual([...MID_TONE]);
  });

  it('every quad is counter-clockwise seen from the camera (front-facing)', () => {
    const s = buildConformanceScene();
    const areas = screenAreas(s.resources, s.world, s.frame);
    expect(areas).toHaveLength(4); // A and B; M's mesh is never created
    expect(areas.every((a) => a > 0)).toBe(true);
  });

  it('its frames are the conformance size and survive the frame codec', () => {
    const s = buildConformanceScene();
    for (const f of [s.frame, s.subsetFrame, s.staleFrame]) {
      expect(f.viewport).toEqual({ width: CONFORMANCE_SIZE, height: CONFORMANCE_SIZE });
      expect(decodeFrame(encodeFrame(f)).ok).toBe(true);
    }
    expect('draw' in s.frame).toBe(false);
  });
});
