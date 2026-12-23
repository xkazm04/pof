import { describe, it, expect } from 'vitest';
import { graphValid } from '@/lib/catalog/acceptance/graphCheckers';
import { linksResolve } from '@/lib/catalog/acceptance/linkCheckers';
import { SPRITE_PROJECTION, spriteSetRendered } from '@/lib/catalog/acceptance/spriteCheckers';

// Three checks that passed on a structure they could not read.

describe('graphValid reads ids before it claims reachability', () => {
  const g = graphValid('graph', 'Graph');

  it('nodes without an id are not one reachable node', () => {
    const r = g({ graph: { nodes: [{ id: 'a' }, { label: 'lost', terminal: true }], edges: [] } });
    expect(r.status).toBe('fail');
    expect(r.detail).toBe('node 1 has no id');
    expect(g({ graph: { nodes: [{}, { terminal: true }], edges: [] } }).status).toBe('fail');
  });

  it('two nodes with one id do not vouch for each other', () => {
    const r = g({ graph: { nodes: [{ id: 'a' }, { id: 'b', terminal: true }, { id: 'b' }], edges: [{ from: 'a', to: 'b' }] } });
    expect(r.status).toBe('fail');
    expect(r.reason).toContain('more than once: b');
  });

  it('a sound graph still passes, with number ids too', () => {
    expect(g({ graph: { nodes: [{ id: 'a' }, { id: 'b', terminal: true }], edges: [{ from: 'a', to: 'b' }] } }).status).toBe('pass');
    expect(g({ graph: { nodes: [{ id: 1 }, { id: 2, terminal: true }], edges: [{ from: 1, to: 2 }] } }).status).toBe('pass');
  });
});

describe('linksResolve', () => {
  const ctx = { catalog: 'c', siblings: {}, has: () => true };

  it('a value that is not a list is not "no links declared"', () => {
    const r = linksResolve()({ links: { catalogId: 'items', entityId: 'sword' } }, ctx);
    expect(r.status).toBe('fail');
    expect(r.reason).toContain('must be a list');
  });

  it('a link without a target is named', () => {
    expect(linksResolve()({ links: [{ catalogId: 'items' }] }, ctx).detail).toBe('link 0 names no target');
    expect(linksResolve()({ links: [null] }, ctx).status).toBe('fail');
  });

  it('no links, and links that resolve, pass as before', () => {
    expect(linksResolve()({}, ctx).status).toBe('pass');
    expect(linksResolve()({ links: [] }, ctx).status).toBe('pass');
    expect(linksResolve()({ links: [{ catalogId: 'items', entityId: 'sword' }] }, ctx).status).toBe('pass');
  });
});

describe('spriteSetRendered counts frames, not places in a list', () => {
  const set = (directions: unknown[]) => ({ sprite: { directions, camera: SPRITE_PROJECTION, frameSize: 128 } });

  it('eight empty places are not eight directions', () => {
    const r = spriteSetRendered('sprite', 'Sprites')(set(Array(8).fill(null)));
    expect(r.status).toBe('pending');
    expect(r.reason).toContain('8 of 8 directions name no frame');
  });

  it('eight frames pass', () => {
    expect(spriteSetRendered('sprite', 'Sprites')(set(Array.from({ length: 8 }, (_, i) => `d${i}.png`))).status).toBe('pass');
  });
});
