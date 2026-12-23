/** An update that changes no field is not a missing scenario: the suite update already knew that. */
import { expect, it } from 'vitest';
import { createScenario, createSuite, deleteSuite, updateScenario, updateSuite } from '@/lib/ai-testing-db';

it('an update without fields returns the scenario as it is, as the suite update does', () => {
  const suite = createSuite({ name: 'Empty update', description: '', targetClass: 'A' });
  const scenario = createScenario({ suiteId: suite.id, name: 'S', description: '', stimuli: [], expectedActions: [] })!;
  expect(updateSuite({ id: suite.id })?.id).toBe(suite.id);
  expect(updateScenario({ id: scenario.id })).toEqual(scenario);
  deleteSuite(suite.id);
  expect(updateScenario({ id: scenario.id })).toBeNull();
});
