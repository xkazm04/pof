/** An enemy's column holds the longest word of its name, up to a limit. */
import { describe, expect, it } from 'vitest';
import { columnWidth, NARROWEST, WIDEST } from '@/components/floor/combat/columns';

describe('the width of an enemy column', () => {
  it('follows the longest word, between the narrowest and the widest', () => {
    expect(columnWidth('Rat')).toBe(NARROWEST);
    for (const name of ['harbour', 'Pickpocket', 'Armoured guard']) expect(columnWidth(name)).toBeGreaterThan(NARROWEST);
    expect(columnWidth('Old harbour')).toBe(columnWidth('harbour'));
    expect(columnWidth('Incomprehensibilities')).toBe(WIDEST);
  });
});
