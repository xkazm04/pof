import { describe, it, expect } from 'vitest';
import { labHref, labUrl, parseLabRoute, withoutLabParams, type LabRoute } from '@/lib/shell/labRoute';
import { parseShellRoute } from '@/lib/shell/shellRoute';

/**
 * scan-sweep --challenge lab-shell-and-navigation/B — the lab's address codec. Legacy modules
 * already had addresses (`/?legacy=1&module=<id>`); no lab location did, so /status could only
 * link to "wherever the lab was last left". A lab address names catalog + entity + step (by
 * LABEL — an index means a different step per canon profile) + view, validated against the
 * closed vocabularies, never trusted.
 *
 * Spark game-cockpit (2026-12-13): `v` is `cockpit|studio|production`, `t` the Production sub-tab;
 * links minted before still parse (`v=catalogs|matrix|canon` -> Production + that tab, `v=game` -> Cockpit).
 */
describe('parseLabRoute — what lab location a URL names', () => {
  it('reads catalog, entity, step label, view and Production sub-tab', () => {
    expect(parseLabRoute('?legacy=0&c=items&e=item-sword&s=Economy&v=production&t=matrix'))
      .toEqual({ catalogId: 'items', entityId: 'item-sword', step: 'Economy', view: 'production', tab: 'matrix' });
    expect(parseLabRoute('?c=items&v=cockpit')).toEqual({ catalogId: 'items', view: 'cockpit' });
    expect(parseLabRoute('?c=items&v=studio')).toEqual({ catalogId: 'items', view: 'studio' });
    // A bare `v=production` keeps whatever sub-tab the lab holds; `t` without Production means nothing.
    expect(parseLabRoute('?c=items&v=production')).toEqual({ catalogId: 'items', view: 'production' });
    expect(parseLabRoute('?c=items&v=cockpit&t=matrix')).toEqual({ catalogId: 'items', view: 'cockpit' });
  });

  it.each([
    ['catalogs', { view: 'production', tab: 'catalogs' }],
    ['matrix', { view: 'production', tab: 'matrix' }],
    ['canon', { view: 'production', tab: 'canon' }],
    ['game', { view: 'cockpit' }],
  ])('a legacy `v=%s` link still lands where it did', (v, expected) => {
    expect(parseLabRoute(`?legacy=0&c=items&e=item-sword&s=Economy&v=${v}`))
      .toEqual({ catalogId: 'items', entityId: 'item-sword', step: 'Economy', ...expected });
  });

  it('the /status evidence link shape (`v=catalogs`) and the Voice casting link shape (`v=game&room=voice&cast=`) parse', () => {
    expect(parseLabRoute('?legacy=0&c=items&e=a&s=Economy&v=catalogs')).toMatchObject({ view: 'production', tab: 'catalogs', step: 'Economy' });
    const casting = '?legacy=0&c=quests&v=game&room=voice&cast=rivet';
    expect(parseLabRoute(casting)).toEqual({ catalogId: 'quests', view: 'cockpit' });
    // The room/cast params are not the lab's: rewriting the address keeps them.
    expect(labUrl(`http://x/${casting}`, { catalogId: 'quests', view: 'cockpit' })).toContain('room=voice&cast=rivet');
  });

  it('validates: an unknown catalog refuses the whole address, an unknown view or tab is dropped, empty is null', () => {
    expect(parseLabRoute('?c=not-a-catalog&e=x')).toBeNull();
    expect(parseLabRoute('?c=items&v=bogus')).toEqual({ catalogId: 'items' });
    expect(parseLabRoute('?c=items&v=production&t=bogus')).toEqual({ catalogId: 'items', view: 'production' });
    expect(parseLabRoute('')).toBeNull();
  });

  it('labHref round-trips through parseLabRoute and names the lab shell whatever the stored preference', () => {
    const loc: LabRoute = { catalogId: 'items', entityId: 'a b', step: 'Icon 2D Art', view: 'production', tab: 'catalogs' };
    const search = new URL(labHref(loc), 'http://x').search;
    expect(search).toContain('v=production&t=catalogs');
    expect(parseLabRoute(search)).toEqual(loc);
    // A lab link opens the lab even when the stored shell preference is legacy.
    expect(parseShellRoute(search, 'legacy').shell).toBe('ecw');
  });

  it('the sub-tab is written only with Production, and leaves with the lab', () => {
    expect(labHref({ catalogId: 'items', view: 'cockpit', tab: 'matrix' })).not.toContain('t=');
    expect(withoutLabParams('http://x/?legacy=0&c=items&v=production&t=matrix&g=gtai')).toBe('/?legacy=0&g=gtai');
  });
});
