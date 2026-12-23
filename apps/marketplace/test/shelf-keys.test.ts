// Arrow keys over the panels of a shelf page.
import { describe, expect, it } from 'vitest';
import { ringStep } from '@m/shelf/runtime/keys';

describe('ringStep', () => {
  it('starts at the near end when nothing is focused', () => {
    expect(ringStep(-1, 1, 8)).toBe(0);
    expect(ringStep(-1, -1, 8)).toBe(7);
  });

  it('steps and wraps both ways', () => {
    expect(ringStep(2, 1, 8)).toBe(3);
    expect(ringStep(7, 1, 8)).toBe(0);
    expect(ringStep(0, -1, 8)).toBe(7);
  });
});
