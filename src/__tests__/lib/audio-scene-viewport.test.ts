import { describe, it, expect } from 'vitest';
import { clampZoom, fitView, panToCenter, IDENTITY_VIEW, MIN_ZOOM, MAX_ZOOM } from '@/lib/audio-scene-viewport';

describe('clampZoom', () => {
  it('clamps below the floor and above the ceiling', () => {
    expect(clampZoom(0.001)).toBe(MIN_ZOOM);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(1.5)).toBe(1.5);
  });

  it('falls back to 1 for non-finite input', () => {
    expect(clampZoom(NaN)).toBe(1);
    expect(clampZoom(Infinity)).toBe(1);
    expect(clampZoom(-Infinity)).toBe(1);
  });
});

describe('panToCenter', () => {
  it('places a content point at the viewport centre', () => {
    const { panX, panY } = panToCenter(2, 800, 600, 100, 50);
    // content point should map to screen centre: pan + zoom*c == viewport/2
    expect(panX + 2 * 100).toBe(400);
    expect(panY + 2 * 50).toBe(300);
  });
});

describe('fitView', () => {
  it('returns identity when there is nothing to fit', () => {
    expect(fitView(null, 800, 600)).toEqual(IDENTITY_VIEW);
    expect(fitView({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, 0, 600)).toEqual(IDENTITY_VIEW);
  });

  it('centres and fits the bounds within the padded canvas', () => {
    const bounds = { minX: 0, minY: 0, maxX: 100, maxY: 100 };
    const vp = fitView(bounds, 800, 600, 50);
    // the bounds centre (50,50) should land at the viewport centre (400,300)
    expect(vp.panX + vp.zoom * 50).toBeCloseTo(400, 6);
    expect(vp.panY + vp.zoom * 50).toBeCloseTo(300, 6);
    // and it should fit inside the padded area
    expect(vp.zoom * 100).toBeLessThanOrEqual(600 - 2 * 50 + 1e-6);
  });

  it('never exceeds the zoom ceiling for a tiny scene', () => {
    const bounds = { minX: 0, minY: 0, maxX: 2, maxY: 2 };
    expect(fitView(bounds, 800, 600).zoom).toBe(MAX_ZOOM);
  });
});
