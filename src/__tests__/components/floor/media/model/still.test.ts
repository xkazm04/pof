/** The small pictures of models are drawn one at a time, once each, and only for a place that still waits for one. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ opened: [] as string[], places: 0, gone: 0, cleared: 0, answer: [] as (() => void)[] }));
vi.mock('@/components/floor/media/model/scene', () => ({
  ModelScene: class {
    renderer = { getContext: () => ({ isContextLost: () => false }) };
    constructor() { h.places++; }
    resize() {} setShown() {} show() {}
    clear() { h.cleared++; }
    picture() { return Promise.resolve(new Blob(['x'])); }
    dispose() { h.gone++; }
  },
}));
vi.mock('@/components/floor/media/model/load', () => ({
  loadModel: (path: string) => new Promise((done, fail) => {
    h.opened.push(path);
    h.answer.push(() => (path.startsWith('bad') ? fail(new Error('no model')) : done({ settled: Promise.resolve() })));
  }),
}));

import { UI_TIMEOUTS } from '@/lib/constants';
import { askStill } from '@/components/floor/media/model/still';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { createElement: () => ({}) });
  Object.assign(h, { opened: [], answer: [], places: 0, gone: 0, cleared: 0 });
  let n = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:${++n}`);
});
afterEach(() => { vi.runAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const url = (p: string) => `/m/${p}`;
const pass = () => vi.advanceTimersByTimeAsync(1);

describe('askStill', () => {
  it('opens one model at a time and tells everyone who asked', async () => {
    const a = vi.fn(), again = vi.fn(), b = vi.fn();
    askStill('a.glb', url, a);
    askStill('a.glb', url, again);
    askStill('b.glb', url, b);
    await pass();
    expect(h.opened).toEqual(['a.glb']);
    h.answer[0]();
    await pass();
    expect([a, again].map((f) => f.mock.calls)).toEqual([[['blob:1']], [['blob:1']]]);
    await pass();
    expect(h.opened).toEqual(['a.glb', 'b.glb']);
    h.answer[1]();
    await pass();
    expect(b).toHaveBeenCalledWith('blob:2');
    expect([h.places, h.cleared]).toEqual([1, 2]);
    const later = vi.fn();
    askStill('a.glb', url, later);
    expect(later).toHaveBeenCalledWith('blob:1');
    expect(h.opened).toHaveLength(2);
  });

  it('skips a model nobody waits for any more, and one that cannot be opened holds nothing up', async () => {
    const seen = vi.fn(), bad = vi.fn(), after = vi.fn();
    askStill('bad.glb', url, bad);
    askStill('passed.glb', url, seen)();
    askStill('after.glb', url, after);
    await pass();
    h.answer[0]();
    await pass(); await pass(); await pass();
    expect(bad).toHaveBeenCalledWith(undefined);
    expect(h.opened).toEqual(['bad.glb', 'after.glb']);
    h.answer[1]();
    await pass();
    expect(after).toHaveBeenCalled();
    expect(seen).not.toHaveBeenCalled();
  });

  it('gives the graphics back after a while', async () => {
    askStill('last.glb', url, vi.fn());
    await pass();
    h.answer[0]();
    await pass();
    expect(h.gone).toBe(0);
    await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.modelStillKept + 1);
    expect(h.gone).toBe(1);
  });
});
