// @vitest-environment node
/** A grader that writes "None." found no defect. */
import { describe, it, expect } from 'vitest';
import { parseGateReply } from '@/lib/visual-gen/input-gate';

describe('input gate reply', () => {
  it.each(['none', 'None.', 'none!', 'N/A.'])('reads DEFECTS=%s as no defect', (word) => {
    expect(parseGateReply(`SCORE=8; DEFECTS=${word}; VERDICT=clean`).defects).toEqual([]);
  });
});
