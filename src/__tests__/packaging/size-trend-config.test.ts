import { describe, it, expect } from 'vitest';
import { getSizeTrend, insertBuild } from '@/lib/packaging/build-history-store';

describe('the size trend', () => {
  it('says which configuration each point is, so a Development build does not read as growth', () => {
    for (const config of ['Shipping', 'Development']) {
      insertBuild({ projectId: 'C:/size-trend', platform: 'Win64', config, status: 'success', sizeBytes: 1000 });
    }
    const mine = getSizeTrend('Win64', 30, 'C:/size-trend').filter((p) => p.projectId !== '');
    expect(mine.map((p) => p.config)).toEqual(['Shipping', 'Development']);
  });
});
