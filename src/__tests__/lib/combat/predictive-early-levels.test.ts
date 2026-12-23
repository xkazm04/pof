import { it, expect } from 'vitest';
import { runPredictiveBalance, DEFAULT_PREDICTIVE_CONFIG as BASE } from '@/lib/combat/predictive-balance';

const deadly = { ...BASE, iterations: 40, sensitivityAttributes: [], tuning: { ...BASE.tuning, enemyDamageMul: 8 }, enemyConfigs: [{ archetypeId: 'brute', count: 1, levelOffset: 0 }] };
const early = (r: ReturnType<typeof runPredictiveBalance>) => r.alerts.filter((a) => /early game too hard/.test(a.message)).map((a) => a.message.split(' vs ')[0]);

it('a deadly first level raises the early-game alarm, also in a one-level sweep', () => {
  expect(early(runPredictiveBalance({ ...deadly, levelRange: [1, 7] }))).toEqual(['Lv.1', 'Lv.4']);
  expect(early(runPredictiveBalance({ ...deadly, levelRange: [1, 1] }))).toEqual(['Lv.1']);
});
