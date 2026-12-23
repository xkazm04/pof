import { describe, it, expect } from 'vitest';
import { labHref, labUrl, parseLabRoute, withoutLabParams, type LabRoute } from '@/lib/shell/labRoute';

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
    expect(parseLabRoute(casting)).toEqual({ catalogId: 'quests', view: 'cockpit', room: 'voice', cast: 'rivet' });
    // Reconciliation of a catalog in the same view keeps the room and its page.
    expect(labUrl(`http://x/${casting}`, { catalogId: 'quests', view: 'cockpit' })).toContain('room=voice&cast=rivet');
  });

  it.each(['lore', 'visual', 'voice', 'connections'] as const)('round-trips the %s sheet and group', (sheet) => {
    const route: LabRoute = { catalogId: 'items', view: 'cockpit', room: 'cast', character: 'a+b /β', group: 'Act #2', sheet };
    const link = new URL(labHref(route), 'http://x');
    expect(parseLabRoute(link.search)).toEqual(route);
    expect(withoutLabParams(link.href)).toBe('/?legacy=0');
    const production = labUrl(link.href, { catalogId: 'items', view: 'production', tab: 'matrix' });
    expect(production).not.toMatch(/(character|sheet|room|group)=/);
  });

  it('keeps only valid fields of the current room, including the empty Voice picker', () => {
    expect(parseLabRoute('?v=cockpit&room=cast&group=one&sheet=voice&cast=rivet', 'quests'))
      .toEqual({ catalogId: 'quests', view: 'cockpit', room: 'cast', group: 'one' });
    expect(parseLabRoute('?room=cast&character=vael&sheet=unknown'))
      .toEqual({ catalogId: 'items', view: 'cockpit', room: 'cast', character: 'vael' });
    expect(parseLabRoute('?room=voice&character=vael&cast=&sheet=visual'))
      .toEqual({ catalogId: 'items', view: 'cockpit', room: 'voice', cast: '' });
    expect(parseLabRoute('?c=unknown&v=cockpit&room=cast')).toBeNull();
    expect(parseLabRoute('?c=items&v=cockpit&room=bogus&sheet=visual')).toEqual({ catalogId: 'items', view: 'cockpit' });
  });

  it('a view named alone opens on the catalog the lab holds; only an unknown catalog refuses the address', () => {
    expect(parseLabRoute('?v=studio', 'quests')).toEqual({ catalogId: 'quests', view: 'studio' });
    expect(parseLabRoute('?v=production&t=matrix')).toEqual({ catalogId: 'items', view: 'production', tab: 'matrix' });
    expect(parseLabRoute('?v=matrix')).toEqual({ catalogId: 'items', view: 'production', tab: 'matrix' });
    expect(parseLabRoute('?c=unknown&v=studio')).toBeNull();
    expect(parseLabRoute('?v=bogus')).toBeNull();
    expect(parseLabRoute('?e=item-1')).toBeNull();
  });

  it('validates: an unknown catalog refuses the whole address, an unknown view or tab is dropped, empty is null', () => {
    expect(parseLabRoute('?c=not-a-catalog&e=x')).toBeNull();
    expect(parseLabRoute('?c=items&v=bogus')).toEqual({ catalogId: 'items' });
    expect(parseLabRoute('?c=items&v=production&t=bogus')).toEqual({ catalogId: 'items', view: 'production' });
    expect(parseLabRoute('')).toBeNull();
  });

  it('labHref round-trips through parseLabRoute', () => {
    const loc: LabRoute = { catalogId: 'items', entityId: 'a b', step: 'Icon 2D Art', view: 'production', tab: 'catalogs' };
    const search = new URL(labHref(loc), 'http://x').search;
    expect(search).toContain('v=production&t=catalogs');
    expect(parseLabRoute(search)).toEqual(loc);
  });

  it('the sub-tab is written only with Production, and leaves with the lab', () => {
    expect(labHref({ catalogId: 'items', view: 'cockpit', tab: 'matrix' })).not.toContain('t=');
    expect(withoutLabParams('http://x/?legacy=0&c=items&v=production&t=matrix&g=gtai')).toBe('/?legacy=0&g=gtai');
  });
});
