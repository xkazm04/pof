import { describe, expect, it } from 'vitest';
import { parseRunSubmission } from '@/lib/level-design/run-ledger';

describe('a generation run report', () => {
  it.each([null, '', '  ', true, []])('is refused when its seed is %j, not stored with seed 0', (seed) => {
    const r = parseRunSubmission({ seed, roomCount: 8 }, 'roomCount');
    expect(r.ok ? r.data : r.error).toMatch(/seed is required/);
  });

  it.each([null, '', false])('is refused when a successful run gives %j rooms, not stored with 0', (roomCount) => {
    const r = parseRunSubmission({ seed: 7, roomCount }, 'roomCount');
    expect(r.ok ? r.data : r.error).toMatch(/roomCount is required/);
  });

  it('still takes numbers and numbers written as text', () => {
    expect(parseRunSubmission({ seed: '42', roomCount: 0 }, 'roomCount')).toMatchObject({ ok: true, data: { seed: 42, count: 0 } });
    expect(parseRunSubmission({ seed: 0, instanceCount: '12' }, 'instanceCount')).toMatchObject({ ok: true, data: { seed: 0, count: 12 } });
  });
});
