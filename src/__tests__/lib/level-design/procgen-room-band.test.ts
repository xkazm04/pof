/** A room band is a promise: ask for 5 to 10 rooms and the preview shows 5 to 10, on every seed. */
import { describe, it, expect } from 'vitest';
import { generatePreview, type PreviewConfig } from '@/lib/level-design/procgen-preview';

const base = { gridWidth: 64, gridHeight: 64, corridorWidth: 3 };
const counts = (cfg: Partial<PreviewConfig> & Pick<PreviewConfig, 'algorithm' | 'roomCountMin' | 'roomCountMax'>, seeds = 300) =>
  Array.from({ length: seeds }, (_, i) => generatePreview({ ...base, ...cfg, seed: `band-${i}` }).rooms.length);

describe.each(['bsp', 'wfc'] as const)('%s keeps to the room band', (algorithm) => {
  it.each([[5, 10], [8, 15], [3, 3], [20, 30], [1, 2]])('%i to %i rooms', (roomCountMin, roomCountMax) => {
    const got = counts({ algorithm, roomCountMin, roomCountMax });
    expect(got.filter((n) => n < roomCountMin || n > roomCountMax)).toEqual([]);
    // The whole band is used, not one number out of it.
    expect(new Set(got).size).toBe(roomCountMax - roomCountMin + 1);
  });

  it('gives as many rooms as fit when the band asks for more than the grid holds', () => {
    const got = counts({ algorithm, roomCountMin: 500, roomCountMax: 600, gridWidth: 32, gridHeight: 32 }, 50);
    expect(Math.min(...got)).toBeGreaterThan(8);
    expect(Math.max(...got)).toBeLessThan(500);
  });
});
