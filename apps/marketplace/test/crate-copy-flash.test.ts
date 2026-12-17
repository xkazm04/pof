// The load flash: while the `warm` class is on <html>, every balloon is painted once, unseen (opacity .002). When
// `warm` leaves, a balloon's own opacity must stay at that value for as long as its visibility does (the same
// .16s delay), or every balloon shows at the top-left corner while it fades out.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/crate/crate.css', import.meta.url), 'utf8');

describe('crate load flash', () => {
  it('delays a balloon\'s opacity exactly as long as its visibility', () => {
    const rule = css.match(/:where\(\.crate\) \.say\{[^}]*\}/);
    expect(rule).not.toBeNull();
    const transition = rule?.[0].match(/transition:([^;}]*)/)?.[1] ?? '';
    expect(transition).toContain('visibility 0s .16s');
    expect(transition).toContain('opacity 0s .16s');
  });
});
