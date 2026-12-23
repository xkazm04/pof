import { describe, it, expect } from 'vitest';
import { itemsVfxWithinBudget } from '@/lib/catalog/acceptance/itemsBespokeCheckers';
import { ITEM_STEP_COPY } from '@/components/layout-lab/steps/itemsSteps';

// `Number(data.cost ?? 0)` read "nobody recorded a cost" as 0 ms, the best cost there is.
const variants = [['Idle glow', 'small']];

describe('a VFX step whose GPU cost was never recorded', () => {
  it.each([['absent', undefined], ['null', null], ['blank', ''], ['a list', []], ['false', false]])('is not a pass: %s', (_n, cost) => {
    const r = itemsVfxWithinBudget({ variants, cost, cap: 0.8 });
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('"cost"');
  });

  it('a budget that is not a number is named, not compared', () => {
    const r = itemsVfxWithinBudget({ variants, cost: 0.4, cap: 'low' });
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('"cap"');
  });

  it('a recorded 0 ms still passes, and an unstated budget still means the default', () => {
    expect(itemsVfxWithinBudget({ variants, cost: 0, cap: 0.8 }).status).toBe('pass');
    expect(itemsVfxWithinBudget({ variants, cost: 0.5 }).status).toBe('pass');
  });

  it('the banner says the cost is missing, not that it is over budget', () => {
    const why = ITEM_STEP_COPY['VFX']({ variants }).why;
    expect(why).toContain('never recorded');
    expect(why).not.toContain('sits over');
  });
});
