import { describe, expect, it } from 'vitest';
import { sweep } from '../src/index.ts';
import { sampleContent } from './fixtures/load.ts';

const content = sampleContent();

describe('bots and the headless sweep', () => {
  it('skilled beats random over 200 seeds, and the 200-battle sweep runs in under 2 s', () => {
    const t0 = performance.now();
    const skilled = sweep(content, 'first-gate', { seeds: 200, bot: 'skilled' });
    const ms = performance.now() - t0;
    const random = sweep(content, 'first-gate', { seeds: 200, bot: 'random' });
    const greedy = sweep(content, 'first-gate', { seeds: 200, bot: 'greedy' });
    expect(skilled.ok && random.ok && greedy.ok).toBe(true);
    if (!skilled.ok || !random.ok || !greedy.ok) return;
    const line = (n: string, r: typeof skilled.value) =>
      `${n}: win ${(r.winRate * 100).toFixed(1)}% turns ${r.meanTurns.toFixed(1)} rounds ${r.meanRounds.toFixed(1)} grades p/c/m ${r.meanGrades.perfect.toFixed(2)}/${r.meanGrades.clean.toFixed(2)}/${r.meanGrades.miss.toFixed(2)} stalled ${r.stalled}`;
    // eslint-disable-next-line no-console
    console.info([line('skilled', skilled.value), line('greedy', greedy.value), line('random', random.value), `skilled sweep of 200: ${ms.toFixed(0)} ms`].join('\n'));
    expect(skilled.value.battles).toBe(200);
    expect(skilled.value.stalled + random.value.stalled + greedy.value.stalled).toBe(0);
    expect(skilled.value.winRate).toBeGreaterThan(random.value.winRate);
    expect(ms).toBeLessThan(2000);
  });

  it("assist turns the skilled bot's near-misses into clean hits, never into perfects", () => {
    const plain = sweep(content, 'first-gate', { seeds: 100, bot: 'skilled', accuracy: 0.5 });
    const assisted = sweep(content, 'first-gate', { seeds: 100, bot: 'skilled', accuracy: 0.5, assist: true });
    if (!plain.ok || !assisted.ok) throw new Error('sweep failed');
    expect(plain.value.meanGrades.clean).toBe(0);
    expect(assisted.value.meanGrades.miss).toBe(0);
    expect(assisted.value.meanGrades.clean).toBeGreaterThan(0);
    // Perfect share is set by accuracy alone; assist does not move it.
    expect(Math.abs(assisted.value.gradeShare.perfect - plain.value.gradeShare.perfect)).toBeLessThan(0.1);
  });
});
