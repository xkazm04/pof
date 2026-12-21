/** The Floor Plan's token pairs keep WCAG AA (lane SHELL): the same audit `node scripts/floor/contrast-audit.mjs` prints. */
import { describe, expect, it } from 'vitest';
import * as tokens from '@/components/floor/tokens/tokens';
import { rtaiThemeFixture } from '@/lib/floor/fixtures';
// @ts-expect-error -- a plain .mjs script without type declarations
import { auditTheme, colour } from '../../../../../scripts/floor/contrast-audit.mjs';

interface Row { fg: string; bg: string; need: number; got: number; ok: boolean }
const fails = (over?: Record<string, string>) => (auditTheme(tokens, over) as Row[]).filter((r) => !r.ok).map((r) => `${r.fg} on ${r.bg}: ${r.got}`);

describe('token contrast', () => {
  it('evaluates the CSS the tokens use', () => {
    expect(colour('color-mix(in srgb, #000000 25%, #ffffff)').slice(0, 3).map(Math.round)).toEqual([191, 191, 191]);
    expect(colour('color-mix(in srgb, #ff0000 calc(50% * 1), transparent)')[3]).toBeCloseTo(0.5);
  });
  it('universal: every text pair is 4.5:1 and every signal 3:1', () => expect(fails()).toEqual([]));
  it('a game theme: every text pair is 4.5:1 (the RTAI theme\u2019s orange marks are its own data, listed here)', () => {
    expect(fails(rtaiThemeFixture().tokens as Record<string, string>)).toEqual(['signal-bad on ground: 2.84', 'signal-bad on sky-2: 2.92', 'highlight on ground: 2.84']);
  });
});
