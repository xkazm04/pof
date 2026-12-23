// @vitest-environment node
/** With a style on, the user's own words are never what gets cut. */
import { describe, it, expect, vi } from 'vitest';
import { applyStyleFragment, styleDnaToPromptFragment, type StyleDna } from '@/lib/visual-gen/style-dna';

const DNA = { palette: ['rust red'], materials: ['worn iron'], mood: ['grim'], render: ['hand painted'], motifs: ['skulls'] } as unknown as StyleDna;
const h = vi.hoisted(() => ({ profile: null as unknown }));
vi.mock('@/lib/visual-gen/style-dna-db', () => ({ styleDnaForProfile: () => h.profile }));

const long = (n: number) => `${'x'.repeat(n - 4)} end`;

describe('a prompt with no room left for the style', () => {
  it.each([1480, 1500, 2400])('of %i characters is sent whole', (n) => {
    expect(applyStyleFragment(long(n), styleDnaToPromptFragment(DNA), 1500)).toBe(long(n));
  });

  it('says that the style was left out, and does not name it as applied', async () => {
    h.profile = { id: 'p', name: 'House style', dna: DNA };
    const { applyStyle } = await import('@/lib/visual-gen/style-apply');
    const out = applyStyle((() => ({})) as never, long(2400), { apply: true }, 1500);
    expect(out.prompt).toBe(long(2400));
    expect(out.styleDnaApplied).toBeNull();
    expect(out.styleDnaWithheld).toMatch(/2400 characters/);
  });

  it('a shorter prompt still gets as much of the style as fits', () => {
    const styled = applyStyleFragment(long(1400), styleDnaToPromptFragment(DNA), 1500);
    expect(styled).toHaveLength(1500);
    expect(styled.startsWith(`${long(1400)}. In the established`)).toBe(true);
  });
});
