// @vitest-environment node
/** The seam axes are all 0 on a clip that never moves, so the measured motion must reach the gate. */
import { describe, it, expect } from 'vitest';
import { measureClip } from '@/lib/motion-gate';
import { resolveTier1 } from '@/lib/anim-critique/tier1';
import { buildClipNpz } from '@/__tests__/fixtures/npz';

const T = 60;
/** Joint 1 swings `amp` metres and returns with no speed at either end; the root carries the body `travel` metres. */
function clip(amp: number, travel = 0) {
  const root = Array.from({ length: T }, (_, t) => [(travel * t) / (T - 1), 0, 0]);
  const swing = (t: number) => (amp * (1 - Math.cos((2 * Math.PI * t) / (T - 1)))) / 2;
  const joints = root.map(([x], t) => [[x, 0, 0], [x + swing(t), 0.4, 0], [x, 0.8, 0]]);
  return buildClipNpz({ joints, root, fps: 30 });
}

describe('a clip measured from its own file', () => {
  it.each([['standing still', 0], ['slid along by the root', 3]])('fails when no joint moves: %s', (_name, travel) => {
    const report = resolveTier1({ clip: { bytes: clip(0, travel) } });
    expect(report.status).toBe('fail');
    expect(report.card?.reason).toContain('No motion');
  });

  it('passes when it moves and closes, and says how far it moved', () => {
    const report = resolveTier1({ clip: { bytes: clip(0.2, 3) } });
    expect(report.status).toBe('pass');
    const m = measureClip(clip(0.2, 3));
    expect(m.ok && m.data.metrics.motionRangeMm).toBeCloseTo(200, 0);
  });
});
