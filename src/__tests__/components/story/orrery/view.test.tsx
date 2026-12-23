/**
 * The composed surface: what one part does to the others. The wheel, the breadcrumbs and the panel
 * read one selection and one centre, so a move made in any of them has to leave the other two true.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { OrreryView } from '@/components/story/orrery/OrreryView';
import { describeNode } from '@/components/story/orrery/render/describe';
import { buildOrreryModel } from '@/lib/story/orrery';
import { installCanvasStub, stubElementBox } from '@/__tests__/components/story/orrery/_canvas';
import type { StoryGraph, StoryNode } from '@/lib/story/types';

function graph(): StoryGraph {
  const nodes: StoryNode[] = [{ id: 'root', kind: 'container', class: 'arc', title: 'The Arc' }];
  for (let a = 1; a <= 3; a++) {
    nodes.push({ id: `a${a}`, kind: 'container', class: 'act', title: `Act ${a}`, parent: 'root' });
    for (let l = 1; l <= 3; l++) nodes.push({ id: `a${a}.l${l}`, kind: 'event', title: `Line ${a}.${l}`, parent: `a${a}` });
  }
  return {
    format: 'pof.storygraph/1', project: 'View', graphId: 'view', revision: 1, profile: { nodeClasses: [] }, variables: [],
    entries: ['a1.l1'], nodes, edges: [{ id: 'e1', from: 'a1.l1', to: 'a3.l1', kind: 'then' }], endings: [],
    budgets: { unit: 'words', basis: 'none', perClass: {} },
  } as StoryGraph;
}

function mount() {
  const { container } = render(<OrreryView datasets={[{ key: 'v', label: 'View · 13 nodes', graph: graph() }]} />);
  const q = (sel: string) => container.querySelector(sel) as HTMLElement;
  const key = (k: string) => act(() => { fireEvent.keyDown(q('[data-role=orrery-canvas]'), { key: k }); });
  const crumbs = () => [...q('[data-role=orrery-crumbs]').querySelectorAll('button, span')].map((c) => c.textContent);
  const search = (text: string) => act(() => {
    fireEvent.change(q('[data-role=orrery-search]'), { target: { value: text } });
    fireEvent.keyDown(q('[data-role=orrery-search]'), { key: 'Enter' });
  });
  return { container, q, key, crumbs, search };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance', 'setTimeout', 'clearTimeout'] });
  installCanvasStub();
  stubElementBox(1200, 760);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the help button', () => {
  it.each([
    ['nothing is selected', [] as string[], false],
    ['a line is selected', ['ArrowRight', 'Enter', 'ArrowDown'], false],
    ['the Audit tab is open', [] as string[], true],
  ])('opens the reading guide when %s, and closes it again', (_name, keys, audit) => {
    const { q, key, container } = mount();
    keys.forEach(key);
    if (audit) act(() => { fireEvent.click([...container.querySelectorAll('[role=tab]')].find((t) => t.textContent?.startsWith('Audit'))!); });
    const btn = q('button[aria-label="How to read the wheel"]');
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    act(() => { fireEvent.click(btn); });
    expect(q('[data-role=orrery-wcard]')?.textContent).toContain('Clockwise is story time');
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    act(() => { fireEvent.click(q('[data-role=orrery-wcard-go]')); });
    expect(q('[data-role=orrery-wcard]')).toBeNull();
    // Focus is not dropped on the page when the button that held it goes away.
    expect(document.activeElement).toBe(q('[data-role=orrery-panelbody]'));
  });
});

describe('what a screen reader is told', () => {
  it('the wheel is named with the size of the story, not of the part drawn', () => {
    const { q } = mount();
    expect(q('[data-role=orrery-canvas]').getAttribute('aria-label')).toMatch(/^Story wheel, 13 nodes\. Arrow keys/);
  });

  it('starts with how to begin, then speaks the tested sentence for the selected node', () => {
    const { q, key } = mount();
    const live = () => q('[data-role=orrery-sr]').textContent;
    expect(live()).toBe('The Arc loaded: 13 nodes. Press an arrow key to start walking the story, or Tab to the controls.');
    key('ArrowRight');
    const model = buildOrreryModel(graph(), 'v');
    expect(live()).toBe(describeNode(model, model.idx.get('a1')!));
    expect(live()).toContain('contains 3 events');
  });
});

describe('the breadcrumbs', () => {
  it('the crumb of the level you are on takes you back to it from a selected line', () => {
    const { key, crumbs, q } = mount();
    ['ArrowRight', 'Enter', 'ArrowDown'].forEach(key);
    expect(crumbs()).toEqual(['The Arc', 'Act 1', 'Line 1.1']);
    const act1 = [...q('[data-role=orrery-crumbs]').querySelectorAll('button')].find((b) => b.textContent === 'Act 1');
    act(() => { fireEvent.click(act1!); });
    expect(crumbs()).toEqual(['The Arc', 'Act 1']);
  });
});

describe('one step up', () => {
  const up = (q: (s: string) => HTMLElement) => act(() => { fireEvent.click(q('[aria-label="Up one level"]')); });

  it.each([
    ['inside an act with a line selected', ['ArrowRight', 'Enter', 'ArrowDown']],
    ['inside an act', ['ArrowRight', 'Enter']],
    ['at the top with an act selected', ['ArrowRight']],
  ])('the Up button and Esc land in the same place %s', (_name, keys) => {
    const viaEsc = mount();
    keys.forEach(viaEsc.key);
    viaEsc.key('Escape');
    // The next move tells the centre apart, which the breadcrumbs alone do not.
    viaEsc.key('ArrowRight');
    const expected = viaEsc.crumbs();
    cleanup();
    const viaButton = mount();
    keys.forEach(viaButton.key);
    up(viaButton.q);
    viaButton.key('ArrowRight');
    expect(viaButton.crumbs()).toEqual(expected);
  });

  it('is never an enabled button that does nothing', () => {
    const { q, key, search } = mount();
    search('root');
    expect((q('[aria-label="Up one level"]') as HTMLButtonElement).disabled).toBe(false);
    up(q);
    expect((q('[aria-label="Up one level"]') as HTMLButtonElement).disabled).toBe(true);
    key('ArrowRight');
    expect((q('[aria-label="Up one level"]') as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('selecting a node that is outside the current centre', () => {
  it('a search result climbs to the level that holds it, and the breadcrumbs stay true', () => {
    const { key, crumbs, search, q } = mount();
    key('ArrowRight');
    key('Enter');
    expect(crumbs()).toEqual(['The Arc', 'Act 1']);
    search('a3.l2');
    expect(q('[data-role=orrery-panel-title]').textContent).toBe('Line 3.2');
    expect(crumbs()).toEqual(['The Arc', 'Line 3.2']);
  });

  it('a result inside the current act does not move the wheel', () => {
    const { key, crumbs, search } = mount();
    key('ArrowRight');
    key('Enter');
    search('a1.l3');
    expect(crumbs()).toEqual(['The Arc', 'Act 1', 'Line 1.3']);
  });

  it('Right after a dive walks to the next act and shows it', () => {
    const { key, crumbs } = mount();
    key('ArrowRight');
    key('Enter');
    key('ArrowRight');
    // Story order: act 1 leads to act 3.
    expect(crumbs()).toEqual(['The Arc', 'Act 3']);
  });
});
