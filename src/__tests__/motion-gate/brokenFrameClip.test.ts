// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { resolveTier1 } from '@/lib/anim-critique/tier1';
import { buildClipNpz } from '@/__tests__/fixtures/npz';

const T = 40;
function clip(bad: number | null) {
  const root = Array.from({ length: T }, () => [0, 0, 0]);
  const joints = root.map((_, t) => [[0, 0, 0], [0.1 * (1 - Math.cos((2 * Math.PI * t) / (T - 1))), 0.4, 0]]);
  if (bad !== null) joints[20][1][1] = bad;
  return buildClipNpz({ joints, root, fps: 30 });
}

describe('a clip with a frame that is not a position', () => {
  it.each([[NaN], [Infinity]])('is not graded, although its first and last frames close: %s', (bad) => {
    const report = resolveTier1({ clip: { bytes: clip(bad) } });
    expect(report.status).toBe('error');
    expect(report.error).toMatch(/not a number/);
  });

  it('the same clip without it passes', () => {
    expect(resolveTier1({ clip: { bytes: clip(null) } }).status).toBe('pass');
  });
});
