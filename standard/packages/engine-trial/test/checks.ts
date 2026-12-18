/** Shared assertions of the trial tests: a passing cell also passed its presentation check and every conformance step. */
import { expect } from 'vitest';
import { CONFORMANCE_STEPS } from '../harness/conformance.ts';
import type { ProbeCell } from '../src/report.ts';

export function expectAllChecks(c: ProbeCell): void {
  expect(c.presentation).toMatchObject({ status: c.api === 'cpu' ? 'not-applicable' : 'pass' });
  expect(c.conformance?.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
  expect(c.conformance?.filter((s) => !s.ok)).toEqual([]);
}
