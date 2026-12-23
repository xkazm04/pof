/** Reading an agent's report: the last complete result wins, and a malformed one can not break the loop. */
import { describe, it, expect } from 'vitest';
import { parseAreaResult } from '@/lib/harness/executor';
import { wrapHarnessResult } from '@/lib/harness/claude-session';
import { reconcileReportedFeatures } from '@/lib/harness/feature-match';

const REAL = { areaId: 'a', completed: true, features: [{ name: 'Attack', status: 'pass', quality: 4, notes: '' }], filesCreated: [], filesModified: [], learnings: ['x'], summary: 'real' };
const TEMPLATE = wrapHarnessResult('{ "areaId": "a", "features": [{ "status": "pass|fail", "quality": <1-5> }] }');

describe('parseAreaResult', () => {
  it('finds the result after a quoted copy of the format', () => {
    expect(parseAreaResult(`I will answer with:\n${TEMPLATE}\nWorking...\n${wrapHarnessResult(JSON.stringify(REAL))}`)?.summary).toBe('real');
  });
  it('takes the last result when an agent reports twice', () => {
    const first = wrapHarnessResult(JSON.stringify({ ...REAL, completed: false, summary: 'first' }));
    expect(parseAreaResult(`${first}\n${wrapHarnessResult(JSON.stringify(REAL))}`)?.summary).toBe('real');
  });
  it('keeps what is readable of a malformed report and drops the rest', () => {
    const odd = { areaId: 'a', completed: true, features: ['Attack', null, { status: 'pass' }, REAL.features[0]], learnings: 'one note', summary: 7 };
    const r = parseAreaResult(wrapHarnessResult(JSON.stringify(odd)))!;
    expect(r.features).toEqual(REAL.features);
    expect(r).toMatchObject({ learnings: [], filesCreated: [], filesModified: [], summary: '' });
  });
  it('is null when no block is a JSON object', () => {
    expect(parseAreaResult(TEMPLATE)).toBeNull();
    expect(parseAreaResult(wrapHarnessResult('null'))).toBeNull();
  });
});

describe('reconcileReportedFeatures', () => {
  it('a feature that passes no longer carries the reason it failed before', () => {
    const f = { id: 'm::Attack', name: 'Attack', status: 'fail', quality: 1, lastSession: 1, failReason: 'no montage' };
    reconcileReportedFeatures([f], [{ name: 'Attack', status: 'pass', quality: 4, notes: '' }], 2);
    expect(f.status).toBe('pass');
    expect(f.failReason).toBeUndefined();
  });
});
