/**
 * The card registry is total over the closed view vocabulary (the type already refuses a missing view; this pins
 * the runtime object too, so no view is mapped to `undefined` by a cast), and the lab-link guard refuses anything
 * that is not a same-origin PoF address.
 */
import { describe, expect, it, vi } from 'vitest';
vi.mock('next/font/google', () => {
  const f = () => ({ className: 'font-mock', variable: 'font-var' });
  return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f };
});

import { CARD_REGISTRY } from '@/components/layout-lab/studio/cards/registry';
import { isLabHref } from '@/components/layout-lab/studio/labNav';
import { slugFromTitle } from '@/components/layout-lab/studio/studioData';
import { langOf } from '@/components/layout-lab/studio/cards/fileCards';
import { STUDIO_SLUG, STUDIO_VIEWS } from '@/lib/studio/studioTypes';

describe('CARD_REGISTRY', () => {
  it('has exactly one renderer per StudioView', () => {
    expect(Object.keys(CARD_REGISTRY).sort()).toEqual([...STUDIO_VIEWS].sort());
    for (const v of STUDIO_VIEWS) expect(typeof CARD_REGISTRY[v]).toBe('function');
  });
});

describe('studio helpers', () => {
  it('accepts only same-origin lab addresses', () => {
    expect(isLabHref('/?legacy=0&c=items&v=production')).toBe(true);
    for (const bad of ['//evil.example/', 'https://evil.example/', 'javascript:alert(1)', '/\\evil', '', 42]) expect(isLabHref(bad)).toBe(false);
  });

  it('derives a valid slug from a title', () => {
    expect(slugFromTitle("Bossart's Boss Fight!")).toBe('bossart-s-boss-fight');
    expect(STUDIO_SLUG.test(slugFromTitle('A very long title that keeps going well past forty characters'))).toBe(true);
  });

  it('picks the highlighter language by extension', () => {
    expect(langOf('src/a.ts')).toBe('typescript');
    expect(langOf('project/scripts/boss.gd')).toBe('text');
  });
});
