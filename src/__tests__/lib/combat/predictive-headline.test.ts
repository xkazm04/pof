import { it, expect } from 'vitest';
import { runPredictiveBalance, DEFAULT_PREDICTIVE_CONFIG as BASE } from '@/lib/combat/predictive-balance';

const one = { ...BASE, iterations: 5, levelRange: [1, 1] as [number, number], sensitivityAttributes: [], enemyConfigs: [{ archetypeId: 'brute', count: 1, levelOffset: 0 }] };

it('the headline counts the encounters that ran and names the ones that did not', () => {
  const { summary } = runPredictiveBalance({ ...one, enemyConfigs: [...one.enemyConfigs, { archetypeId: 'renamed-since', count: 1, levelOffset: 0 }] });
  expect(summary).toContain('across 1 encounter type (not simulated: renamed-since)');
});
