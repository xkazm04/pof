/**
 * Shared assertions of the trial tests: a passing cell also passed its presentation check and every conformance step
 * it ran. Every executor ran the twenty-three steps of boundary versions 1 and 2. Of the twenty of version 3, an
 * executor that reports `boundary-v2-drawing` ran the two look refusals and not the other eighteen; the CPU reference
 * ran all but the four that need a shadow map or texture levels; any other executor ran them all, whatever it reports
 * lacking (a GPU executor that reports `no-shadow-map` fails the shadow steps, it does not skip them).
 */
import { expect } from 'vitest';
import { BOUNDARY_3_STEPS, CONFORMANCE_STEPS, NOT_RUN_BOUNDARY_2, notRunFor } from '../harness/conformance.ts';
import type { ProbeCell } from '../src/report.ts';

/** The version 3 steps an executor with this id and these features records as not run, each with its reason. */
export function expectedNotRun(features: readonly string[], executor?: string): [string, string][] {
  if (features.includes('boundary-v2-drawing')) {
    return BOUNDARY_3_STEPS.filter((n) => n !== 'unknown-look' && n !== 'wrong-look-hash').map((n): [string, string] => [n, NOT_RUN_BOUNDARY_2]);
  }
  const out: [string, string][] = [];
  if (executor !== 'cpu') return out;
  if (features.includes('no-texture-levels')) out.push(['stylised-suppression', notRunFor('no-texture-levels')]);
  if (features.includes('no-shadow-map')) out.push(['shadow', notRunFor('no-shadow-map')], ['shadow-part', notRunFor('no-shadow-map')]);
  // The water step needs texture levels and a shadow map: the first it lacks, in that order, is its reason.
  const water = ['no-texture-levels', 'no-shadow-map'].find((x) => features.includes(x));
  if (water !== undefined) out.push(['water', notRunFor(water)]);
  return out;
}

/** Every check of a cell passed, but for the conformance steps `failing` names, which failed (default none). */
export function expectAllChecks(c: ProbeCell, failing: readonly string[] = []): void {
  expect(c.presentation).toMatchObject({ status: c.api === 'cpu' ? 'not-applicable' : 'pass' });
  expect(c.conformance?.map((s) => s.name)).toEqual([...CONFORMANCE_STEPS]);
  expect(c.conformance?.filter((s) => !s.ok).map((s) => s.name)).toEqual([...failing]);
  expect(c.conformance?.slice(0, 23).filter((s) => s.notRun)).toEqual([]);
  expect(c.conformance?.filter((s) => s.notRun).map((s) => [s.name, s.detail])).toEqual(expectedNotRun(c.info?.features ?? [], c.info?.executor));
}
