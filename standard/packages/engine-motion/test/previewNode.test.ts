import { describe, expect, it } from 'vitest';
import { JOINT_INDEX, localRotation, restPose, rigFor, type Pose, type RigMeasurements } from '../src/index.ts';
// Through the package's subpath, as engine-trial imports it; the index does not export the preview.
import { PREVIEW_BACKGROUND, previewFrames } from '@pof-std/engine-motion/previewNode';

const ADULT: RigMeasurements = {
  height: 1.75,
  headScale: 1,
  pelvisHeight: 0.96,
  legLength: 0.92,
  armLength: 0.58,
  shoulderWidth: 0.37,
  hipWidth: 0.175,
  handLength: 0.19,
  handBreadth: 0.085,
  footLength: 0.265,
};

/** Whether a pixel differs from the background. */
const inked = (rgba: Uint8Array, i: number): boolean => PREVIEW_BACKGROUND.some((c, k) => rgba[i * 4 + k] !== c);

/** The rows [top, bottom] holding figure pixels in the columns [x0, x1). */
function rowsInked(img: { width: number; height: number; rgba: Uint8Array }, x0: number, x1: number): [number, number] {
  let top = -1;
  let bottom = -1;
  for (let y = 0; y < img.height; y++) {
    for (let x = x0; x < x1; x++) {
      if (inked(img.rgba, y * img.width + x)) {
        if (top < 0) top = y;
        bottom = y;
        break;
      }
    }
  }
  return [top, bottom];
}

describe('the capsule preview (Node only)', () => {
  const rig = rigFor(ADULT);

  it('draws one frame per pose, front and side views side by side, the figure as tall as the body', () => {
    const bent: Pose = restPose(rig);
    bent.local.set(localRotation(rig, 'spine1', [30, 0, 0]), JOINT_INDEX.spine1 * 4);
    const frames = previewFrames([restPose(rig), bent], rig);
    expect(frames).toHaveLength(2);
    const f = frames[0];
    expect(f.width).toBe(2 * f.height * (2 / 3));
    for (const [x0, x1] of [[0, f.width / 2], [f.width / 2, f.width]]) {
      const [top, bottom] = rowsInked(f, x0, x1);
      expect(top).toBeGreaterThanOrEqual(0);
      // Crown to soles at the preview's scale, within a capsule radius either way (the ground strip sits below).
      const tallPx = (bottom - top) / (f.height / 2.2);
      expect(tallPx).toBeGreaterThan(1.6);
      expect(tallPx).toBeLessThan(1.95);
    }
    // The bow changes the picture.
    expect(Buffer.from(frames[1].rgba).equals(Buffer.from(f.rgba))).toBe(false);
  });

  it('is deterministic: the same poses give the same pixels', () => {
    const a = previewFrames([restPose(rig)], rig)[0];
    const b = previewFrames([restPose(rig)], rig)[0];
    expect(Buffer.from(a.rgba).equals(Buffer.from(b.rgba))).toBe(true);
  });
});
