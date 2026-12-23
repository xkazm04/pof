import { describe, it, expect } from 'vitest';
import { parseTestName } from '@/lib/test-gate-runner/parse';

const reason = (name: string) => `live-UE runner not yet run: ${name}`;

describe('a stored test name goes into the editor command line', () => {
  it.each(['T;Exec x', 'T, py import os', 'A+B', 'T" -run=x "', 'T\nQuit'])('refuses %j', (name) => {
    expect(parseTestName(reason(name))).toBeNull();
  });
  it.each(['VSFooTest', 'Project.Functional Tests.PoF.Loot-Table_2.Config', 'PoF.A (L3)'])('keeps %j', (name) => {
    expect(parseTestName(reason(name))).toBe(name);
  });
});
