// @vitest-environment jsdom
/**
 * The engine's own contract, driven without React: a glide that is interrupted, a wheel that is
 * hidden and shown again, and what survives new props. Frames and the clock are faked, so every
 * step is exact.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildOrreryModel } from '@/lib/story/orrery/model';
import { createOrreryEngine, type EngineProps } from '@/components/story/orrery/render/engine';
import { viewStateFor } from '@/components/story/orrery/render/geometry';
import { readOrreryPalette } from '@/components/story/orrery/render/palette';
import type { Hit } from '@/components/story/orrery/render/hitTest';
import type { OrreryModel } from '@/lib/story/orrery';
import type { StoryGraph, StoryNode } from '@/lib/story/types';
import { installCanvasStub } from './_canvas';

const W = 1200;
const H = 760;

function graph(): StoryGraph {
  const nodes: StoryNode[] = [{ id: 'root', kind: 'container', class: 'arc', title: 'The Arc' }];
  for (let a = 0; a < 3; a++) {
    nodes.push({ id: `a${a}`, kind: 'container', class: 'act', title: `Act ${a + 1}`, parent: 'root' });
    for (let l = 0; l < 4; l++) {
      nodes.push({ id: `a${a}.l${l}`, kind: 'event', title: `Line ${a + 1}.${l + 1}`, parent: `a${a}` });
    }
  }
  return {
    format: 'pof.storygraph/1',
    project: 'Engine',
    graphId: 'engine',
    revision: 1,
    profile: { nodeClasses: [] },
    variables: [],
    entries: ['a0.l0'],
    nodes,
    edges: [{ id: 'e1', from: 'a0.l0', to: 'a1.l0', kind: 'then' }],
    endings: [],
    budgets: { unit: 'words', basis: 'none', perClass: {} },
  } as StoryGraph;
}

const at = (m: OrreryModel, id: string) => m.idx.get(id) ?? -1;

function mountEngine(model = buildOrreryModel(graph(), 'engine')) {
  const hovers: (Hit | null)[] = [];
  const props: EngineProps = {
    model,
    focus: model.root,
    selected: -1,
    lens: null,
    show: { impact: true, paths: true, influence: true, flags: true },
  };
  const engine = createOrreryEngine(props, { onStats: () => undefined, onHover: (h) => hovers.push(h) });
  engine.attach(document.createElement('canvas'), document.createElement('canvas'));
  engine.setPalette(readOrreryPalette(document.body));
  engine.resize(W, H, 1);
  vi.advanceTimersByTime(100);
  return { engine, model, props, hovers };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'],
  });
  installCanvasStub();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('new props', () => {
  it('new evidence over the same story keeps the zoom and pan, and repaints', () => {
    const g = graph();
    const { engine, props } = mountEngine(buildOrreryModel(g, 'engine'));
    engine.wheelZoom(300, 300, -200, 0);
    vi.advanceTimersByTime(400);
    const before = { ...engine.camera() };
    const bakes = engine.stats().bakes;
    engine.setProps({ ...props, model: buildOrreryModel({ ...g, evidence: { runs: [], reach: {} } }, 'engine') });
    vi.advanceTimersByTime(100);
    expect(engine.camera()).toEqual(before);
    expect(engine.stats().bakes).toBe(bakes + 1);
  });

  it('another story starts at fit', () => {
    const { engine, props } = mountEngine();
    const fit = engine.camera().scale;
    engine.wheelZoom(300, 300, -200, 0);
    vi.advanceTimersByTime(400);
    engine.setProps({ ...props, model: buildOrreryModel(graph(), 'other') });
    expect(engine.camera().scale).toBeCloseTo(fit, 9);
  });
});

describe('the hover', () => {
  it('is taken back out loud when a dive moves the sector away', () => {
    const { engine, model, props, hovers } = mountEngine();
    const act = at(model, 'a1');
    engine.setHover({ i: act, zone: 'ring' });
    engine.setProps({ ...props, focus: act });
    expect(hovers).toEqual([{ i: act, zone: 'ring' }, null]);
  });
});

describe('the zoom buttons', () => {
  it('three quick presses zoom as far as three slow ones', () => {
    const { engine } = mountEngine();
    const start = engine.camera().scale;
    for (let k = 0; k < 3; k++) {
      engine.zoomBy(1.6);
      vi.advanceTimersByTime(20);
    }
    vi.advanceTimersByTime(600);
    expect(engine.camera().scale / start).toBeCloseTo(1.6 ** 3, 5);
  });
});

describe('a wheel that was hidden', () => {
  it('paints again when it is shown, on the act it was diving into', () => {
    const { engine, model, props } = mountEngine();
    const act = at(model, 'a1');
    engine.setProps({ ...props, focus: act });
    vi.advanceTimersByTime(200);
    engine.pause();
    vi.advanceTimersByTime(1000);
    const bakes = engine.stats().bakes;
    engine.resume();
    engine.invalidate();
    vi.advanceTimersByTime(100);
    expect(engine.stats().bakes).toBe(bakes + 1);
    expect(engine.view().focus).toBe(act);
    expect(engine.view().vs).toEqual(viewStateFor(model, act));
  });
});

describe('a glide that is interrupted', () => {
  const interruptions: [string, (e: ReturnType<typeof mountEngine>['engine']) => void][] = [
    ['a press', (e) => { e.beginDrag(600, 400); e.endDrag(); }],
    ['a scroll', (e) => e.wheelZoom(600, 400, -100, 0)],
    ['the zoom button', (e) => e.zoomBy(1.6)],
    ['fit', (e) => e.fit()],
    ['a resize', (e) => e.resize(W - 200, H, 1)],
  ];

  it.each(interruptions)('%s lands the wheel on the act it was diving into', (_name, interrupt) => {
    const { engine, model, props } = mountEngine();
    const act = at(model, 'a1');
    engine.setProps({ ...props, focus: act });
    vi.advanceTimersByTime(200);
    interrupt(engine);
    vi.advanceTimersByTime(1500);
    engine.invalidate();
    vi.advanceTimersByTime(100);
    expect(engine.view().focus).toBe(act);
    expect(engine.view().vs).toEqual(viewStateFor(model, act));
  });

  it('spends the second half of a double-click on the dive instead of clicking what is now below it', () => {
    const { engine, model, props } = mountEngine();
    engine.setProps({ ...props, focus: at(model, 'a1') });
    vi.advanceTimersByTime(120);
    engine.beginDrag(600, 400);
    expect(engine.endDrag()).toBe(true);
    engine.beginDrag(600, 400);
    expect(engine.endDrag()).toBe(false);
  });

  it('a resize during a dive fits the new size', () => {
    const { engine, model, props } = mountEngine();
    engine.setProps({ ...props, focus: at(model, 'a1') });
    vi.advanceTimersByTime(200);
    engine.resize(W - 200, H, 1);
    vi.advanceTimersByTime(1500);
    expect(engine.camera().cx).toBeCloseTo((W - 200) / 2, 5);
  });

  it('does not restart the glide when only the selection changes on the way', () => {
    const { engine, model, props } = mountEngine();
    const act = at(model, 'a1');
    engine.setProps({ ...props, focus: act });
    vi.advanceTimersByTime(500);
    engine.setProps({ ...props, focus: act, selected: at(model, 'a1.l0') });
    vi.advanceTimersByTime(200);
    expect(engine.view().focus).toBe(act);
  });
});
