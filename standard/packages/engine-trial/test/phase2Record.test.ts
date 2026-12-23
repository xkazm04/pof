import { expect, it } from 'vitest';
import { recordedRun } from '../src/phase2.ts';

it('a partial run keeps the figures of a recorded run of the same world and settings only', () => {
  const index = { catalogSha256: 'cat', policy: 'levels-v1', size: { width: 320, height: 180 } };
  const run = { ledgerPeakBytes: 5 };
  expect(recordedRun({ ...index, run }, index)).toEqual(run);
  for (const other of [{ catalogSha256: 'old' }, { policy: 'levels-v2' }, { size: { width: 640, height: 360 } }]) {
    expect(recordedRun({ ...index, ...other, run }, index), JSON.stringify(other)).toBeUndefined();
  }
  expect(recordedRun({ ...index }, index)).toBeUndefined();
});
