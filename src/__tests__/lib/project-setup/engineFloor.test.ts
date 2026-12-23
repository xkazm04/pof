import { describe, it, expect } from 'vitest';
import { parseRelease, compareReleases } from '@/lib/project-setup/engineFloor';

// Arm A is the replaced rule, inlined (the browse route's localeCompare engine sort).
const armASortNewest = (vs: string[]) => [...vs].sort((a, b) => b.localeCompare(a));

describe('engine releases', () => {
  it('newest engine is chosen by parsed release, not text', () => {
    const installed = ['5.9.0', '5.10.0', '5.8.3'];
    expect(armASortNewest(installed)[0]).toBe('5.9.0');
    expect([...installed].sort((a, b) => compareReleases(b, a))[0]).toBe('5.10.0');
  });

  it('parses the release part and drops decoration', () => {
    expect(parseRelease('5.8.3-custom+cl58210709')).toEqual([5, 8, 3]);
    expect(parseRelease('5.8')).toEqual([5, 8, 0]);
    expect(parseRelease('{4B2C9E1A-0D3F-4A6B-9C1E-7F00A1B2C3D4}')).toBeNull();
    expect(parseRelease(null)).toBeNull();
  });
});
