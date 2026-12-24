/** The invented combat test the lab's tests use fits the contract, at every size. */
import { describe, expect, it } from 'vitest';
import { FloorCombatSchema } from '@/lib/floor/model/combat';
import { bigCombat } from '@/__tests__/components/floor/combat/bigCombat';

describe('the invented combat test', () => {
  it.each([[1, 1], [18, 12], [100, 100]])('%i weapons against %i enemies', (w, e) => {
    const c = bigCombat(w, e), [r] = c.results;
    expect(FloorCombatSchema.parse(c)).toEqual(c);
    expect(bigCombat(w, e)).toEqual(c);
    for (const v of r.views) { expect(v.rows).toHaveLength(w); expect(v.rows.every((row) => row.length === e)).toBe(true); }
  });
});
