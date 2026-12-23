/** The optimizer added a fixed number per kind of edit and called the sum a predicted improvement. */
import { expect, it } from 'vitest';
import { optimizePrompt } from '@/lib/prompt-evolution/engine';

type Args = Parameters<typeof optimizePrompt>;
// Every success asked for a build check, so the optimizer adds one; project context is measured in the first test only.
const session = (success: boolean, prompt: string) => ({ success, prompt, promptLength: prompt.length } as unknown as Args[2][number]);
const sessions = [1, 2, 3].map(() => session(true, 'Create it, then verify the build')).concat(session(false, 'Create it'));
const stats = (over: object) => ({
  successRate: 0.5, contextInjectedCount: 0, contextInjectedSuccessRate: 0, noContextSuccessRate: 0.5, ...over,
}) as unknown as Args[3];

it('says the measured difference for project context', () => {
  const r = optimizePrompt('Fix it', 'arpg-combat', sessions, stats({ contextInjectedCount: 5, contextInjectedSuccessRate: 0.9, noContextSuccessRate: 0.5 }));
  expect(r.diffs.map((d) => d.type)).toContain('add-context');
  expect(r.predictedImprovement).toBeCloseTo(0.4, 5);
});

it('says nothing when the edits it made were never measured', () => {
  const r = optimizePrompt('Fix it', 'arpg-combat', sessions, stats({}));
  expect(r.diffs.length).toBeGreaterThan(0);
  expect(r.predictedImprovement).toBeNull();
});
