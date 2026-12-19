/**
 * Shared assertions of the trial tests: a passing cell also passed its presentation check and every conformance step
 * it ran. An executor that still reports `boundary-v1-drawing` ran `busy` and `forced-loss` and not the other nine
 * boundary-2 steps; any other executor ran them all.
 */
import { expect } from 'vitest';
import { BOUNDARY_2_STEPS, CONFORMANCE_STEPS, NOT_RUN_BOUNDARY_1 } from '../harness/conformance.ts';
import type { ProbeCell } from '../src/report.ts';

export function expectAllChecks(c: ProbeCell): void {
  expect(c.presentation).toMatchObject({ status: c.api === 'cpu' ? 'not-applicable' : 'pass' });
  expect(c.conformance?.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
  expect(c.conformance?.filter((s) => !s.ok)).toEqual([]);
  const boundary1 = c.info?.features.includes('boundary-v1-drawing') === true;
  const notRun = boundary1 ? BOUNDARY_2_STEPS.filter((n) => n !== 'busy' && n !== 'forced-loss') : [];
  expect(c.conformance?.filter((s) => s.notRun).map((s) => s.name)).toEqual(notRun);
  expect(c.conformance?.filter((s) => s.notRun).every((s) => s.detail === NOT_RUN_BOUNDARY_1)).toBe(true);
}
