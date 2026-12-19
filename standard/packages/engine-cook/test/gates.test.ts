import { describe, expect, it } from 'vitest';
import { createGateLog } from '../src/index.ts';

describe('gate log', () => {
  it('is refused only after a refuse', () => {
    const log = createGateLog();
    expect(log.refused()).toBe(false);
    log.add({ gate: 'a', state: 'warn', subject: 's', detail: 'd' });
    log.add({ gate: 'b', state: 'repair', subject: 's', detail: 'd' });
    log.add({ gate: 'c', state: 'unmeasured', subject: 's', detail: 'd' });
    expect(log.refused()).toBe(false);
    log.add({ gate: 'd', state: 'refuse', subject: 's', detail: 'd' });
    expect(log.refused()).toBe(true);
  });

  it('keeps insertion order', () => {
    const log = createGateLog();
    for (const gate of ['z', 'a', 'm']) log.add({ gate, state: 'warn', subject: 's', detail: 'd' });
    expect(log.all().map((f) => f.gate)).toEqual(['z', 'a', 'm']);
  });
});
