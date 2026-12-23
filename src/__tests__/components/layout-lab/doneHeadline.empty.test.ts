/** A pipeline without steps has proved nothing, so its headline must not read as finished. */
import { describe, it, expect } from 'vitest';
import { doneHeadline, summarizeDoneProvenance } from '@/components/layout-lab/coachProvenance';

describe('doneHeadline without steps', () => {
  it('an entity with no steps is not "All done"', () => {
    const h = doneHeadline(summarizeDoneProvenance([], () => undefined));
    expect(h.verified).toBe(false);
    expect(h.headline).not.toMatch(/done/i);
  });
});
