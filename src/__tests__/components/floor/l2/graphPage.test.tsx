import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import type { GraphDoc, GraphEdge, GraphItem, GraphNode } from '@/lib/floor/model/l2/graph';
import { buildScene, estimate, fitZoom, lines, shortBody, stepZoom, twoWay } from '@/components/floor/l2/graph/scene';
import { drawnLinks, isBanded } from '@/components/floor/l2/graph/links';
import { spread, type Drawing, type Rect } from '@/components/floor/l2/graph/layout';
import Player, { standing, type Trail } from '@/components/floor/l2/graph/Player';
import GraphPage from '@/components/floor/l2/graph';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import Diagram, { type Pick } from '@/components/floor/l2/graph/Diagram';
import { nearest, type Way } from '@/components/floor/l2/graph/move';
import { rulerOf } from '@/components/floor/l2/graph/Clip';

afterEach(cleanup);

const node = (id: string, more: Partial<GraphNode> = {}): GraphNode => ({ id, title: `State ${id}`, role: 'step', ...more });
const edge = (from: string, to: string, label?: string, kind: GraphEdge['kind'] = 'go'): GraphEdge => ({ id: `${from}>${to}${label ?? ''}`, from, to, kind, ...(label ? { label } : {}) });
const words = { node: 'state', nodes: 'states', edge: 'change', edges: 'changes' };
const doc = (nodes: GraphNode[], edges: GraphEdge[], entry = nodes[0].id): GraphDoc => ({ nodes, edges, entry, relation: 'own', words });

const MACHINE = doc(
  [node('idle', { role: 'entry' }), node('patrol', { body: 'Walks between way points' }), node('chase'), node('attack'), node('flee'), node('dead', { role: 'end' })],
  [
    edge('idle', 'patrol', 'No target and waited four seconds'), edge('patrol', 'idle', 'Queue empty'), edge('idle', 'chase', 'Target in range'), edge('chase', 'idle', 'No target'), edge('patrol', 'chase', 'Target in range'),
    edge('chase', 'attack', 'Close enough'), edge('attack', 'chase', 'Too far'), edge('attack', 'flee', 'Low health'), edge('chase', 'flee', 'Low health'), edge('flee', 'idle', 'Got away'), edge('attack', 'idle', 'No target'),
    ...['idle', 'patrol', 'chase', 'attack', 'flee'].map((x) => edge(x, 'dead', 'Health is zero')),
  ],
);

/** A repeatable graph of any size: a small linear congruential sequence, no randomness. */
function made(seed: number, n: number): GraphDoc {
  let x = seed;
  const next = (m: number) => { x = (x * 1103515245 + 12345) % 2147483648; return x % m; };
  const nodes = Array.from({ length: n }, (_, i) => node(`n${i}`, { title: `Place ${'word '.repeat(next(4) + 1)}`, ...(next(2) ? { body: 'What happens while it stands here' } : {}) }));
  const edges = new Map<string, GraphEdge>();
  for (let i = 1; i < n; i++) { const e = edge(`n${next(i)}`, `n${i}`, next(3) ? `Rule ${'long '.repeat(next(6))}${i}` : undefined); edges.set(e.id, e); }
  for (let i = 0; i < n; i++) { const [a, b] = [next(n), next(n)]; if (a !== b) { const e = edge(`n${a}`, `n${b}`, `Extra ${i}`); edges.set(e.id, e); } }
  return doc(nodes, [...edges.values()]);
}

const hit = (a: Rect, b: Rect) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.5 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.5;
function overlaps(d: Drawing): string[] {
  const all = [...Object.entries(d.nodes), ...Object.entries(d.links).flatMap(([k, l]) => (l.label ? [[k, l.label] as [string, Rect]] : []))];
  return all.flatMap(([a, ra], i) => all.slice(i + 1).flatMap(([b, rb]) => (hit(ra, rb) ? [`${a} / ${b}`] : [])));
}
const outside = (d: Drawing) => Object.values(d.nodes).filter((r) => r.x < 0 || r.y < 0 || r.x + r.w > d.w + 1 || r.y + r.h > d.h + 1);

describe('graph layout', () => {
  it('puts no box or label on another, in either direction, for machines and made graphs', () => {
    for (const g of [MACHINE, ...[3, 7, 11, 19, 23].map((s, i) => made(s, 6 + i * 3))]) for (const stage of [{ w: 1060, h: 590 }, { w: 500, h: 1400 }, { w: 1800, h: 500 }]) {
      const { drawing } = buildScene(g, stage);
      expect(overlaps(drawing)).toEqual([]);
      expect(outside(drawing)).toEqual([]);
      expect(Object.keys(drawing.nodes).length).toBe(g.nodes.length);
    }
  });

  it('gives the same drawing for the same graph', () => {
    expect(JSON.stringify(buildScene(MACHINE, { w: 1000, h: 600 }).drawing)).toBe(JSON.stringify(buildScene(MACHINE, { w: 1000, h: 600 }).drawing));
  });

  it('shares one line between two states with a way each, and says a rule that holds everywhere once', () => {
    const { links, any } = drawnLinks(MACHINE);
    expect(links.filter((l) => twoWay(l)).map((l) => `${l.a} ${l.b}`)).toContain('idle patrol');
    expect(any.get('dead')?.labels).toEqual(['Health is zero']);
    expect(links.some((l) => l.b === 'dead' || l.a === 'dead')).toBe(false);
    // Nothing is lost: every change is on a line or on the place it always leads to.
    expect(links.reduce((n, l) => n + l.rows.length, 0) + (any.get('dead')?.edges.length ?? 0)).toBe(MACHINE.edges.length);
  });

  it('draws one line of steps as acts side by side without overlaps', () => {
    const nodes = Array.from({ length: 14 }, (_, i) => node(`b${i}`, { group: `Act ${Math.floor(i / 3) + 1}` }));
    const g = doc(nodes, nodes.slice(1).map((n, i) => edge(`b${i}`, n.id)));
    expect(isBanded(g)).toBe(true);
    const { drawing } = buildScene(g, { w: 1000, h: 700 });
    expect(Object.keys(drawing.bands ?? {}).length).toBe(5);
    expect(overlaps(drawing)).toEqual([]);
    expect(outside(drawing)).toEqual([]);
  });

  it('keeps the minimum distance when spreading a row', () => {
    const at = spread([0, 0, 0, 50], [10, 10, 10], [1, 1, 1, 1]);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThanOrEqual(10 - 1e-9);
  });

  it('counts lines, keeps words at 12px or more, and shortens a body to a clause without engine names', () => {
    expect(lines('one two three', 1000, 13, 500, estimate)).toBe(1);
    expect(lines('one two three', 40, 13, 500, estimate)).toBe(3);
    expect(fitZoom(0.2) * 13).toBeGreaterThanOrEqual(12);
    expect(stepZoom(1, 1)).toBeGreaterThan(1);
    expect(stepZoom(1, -1)).toBeLessThan(1);
    expect(shortBody('Fires Ability.Quest.Start; the quest moves on')).toBe('The quest moves on');
  });
});

const TALK: GraphDoc = {
  ...doc(
    [node('hello', { role: 'entry', speaker: 'Guard', title: 'State your business.' }), node('ask', { speaker: 'You', player: true, title: 'Let me in.' }), node('yes', { role: 'end', title: 'Gate opens' }), node('no', { role: 'end', title: 'Gate stays shut' })],
    [edge('hello', 'ask', 'Ask', 'choice'), edge('ask', 'yes', 'Wit 14 or more'), edge('ask', 'no', 'Wit under 14')],
  ),
};

const RECORD: GraphItem = {
  kind: 'graph', l1: { node: 'state-graph', id: 'x', name: 'X' }, title: 'X', state: 'partial', form: 'states', family: 'State graph', purpose: 'Decides.', graph: MACHINE, checks: [],
  steps: [{ name: 'State Graph', state: 'done', reason: 'Passed its automatic check.' }, { name: 'Test Gate', state: 'partial', reason: 'The engine test is not built yet.' }], sources: [],
};
function page(item: GraphItem) {
  Element.prototype.scrollIntoView ??= () => {}; // jsdom has none
  const none = () => undefined;
  const dir = {} as DeskContext['dir'];
  const ctx = { gameId: 'pof', dir, page: { kind: 'graph', key: 'x', gameId: 'pof', item }, open: none, dialog: none, sources: none, close: none } as Partial<DeskContext> as DeskContext;
  return render(<GraphPage ctx={ctx} item={item} />);
}

describe('graph page parts', () => {
  it('plays a conversation to its end and starts again', () => {
    const Host = () => { const [t, setT] = useState<Trail>([]); return <><output>{standing(TALK, t)}</output><Player doc={TALK} trail={t} onTrail={setT} /></>; };
    const { container, getByText } = render(<Host />);
    const at = () => container.querySelector('output')?.textContent;
    expect(at()).toBe('hello');
    fireEvent.click(getByText('\u201CLet me in.\u201D'));
    expect(container.textContent).toContain('The game checks');
    fireEvent.click(getByText('Wit under 14'));
    expect(at()).toBe('no');
    expect(container.textContent).toContain('How it ends');
    fireEvent.click(getByText('Step back'));
    expect(at()).toBe('ask');
    fireEvent.click(getByText('Start again'));
    expect(at()).toBe('hello');
  });

  it('makes every state and every rule a button that chooses it', () => {
    const picks: Pick[] = [];
    const { container, getByText } = render(<Diagram doc={MACHINE} pick={null} onPick={(p) => picks.push(p)} bar={null} />);
    expect(container.querySelectorAll('[data-node]').length).toBe(6);
    fireEvent.click(container.querySelector('[data-node="attack"]') as Element);
    fireEvent.click(getByText('Close enough'));
    expect(picks).toEqual([{ node: 'attack' }, { edge: 'chase>attackClose enough' }]);
    expect(container.textContent).toContain('From any state: Health is zero');
  });

  it('is one Tab stop: arrows walk it, Enter chooses, Esc clears the choice first', () => {
    Element.prototype.scrollIntoView ??= () => {}; // jsdom has none
    const Page = () => { const [pick, setPick] = useState<Pick>(null); return <><Diagram doc={MACHINE} pick={pick} onPick={setPick} bar={null} /><output>{JSON.stringify(pick)}</output></>; };
    const { container } = render(<Page />);
    const stops = () => [...container.querySelectorAll<HTMLElement>('[data-testid="graph-viewport"], [data-testid="graph-viewport"] button')].filter((x) => x.tabIndex === 0).map((x) => x.dataset.node);
    const press = (key: string) => fireEvent.keyDown(document.activeElement ?? document.body, { key });
    const on = () => (document.activeElement as HTMLElement).dataset.node;
    expect(stops()).toEqual(['idle']);
    press('ArrowDown');
    expect(on()).toBe('idle');
    const seen = new Set<string | undefined>();
    for (const key of ['ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft']) { press(key); seen.add(on()); }
    expect(seen.size).toBeGreaterThan(1);
    expect(container.querySelector('output')?.textContent).toBe('null'); // walking chooses nothing
    expect(stops()).toEqual([on()]);
    fireEvent.click(document.activeElement as Element);
    expect(container.querySelector('output')?.textContent).toBe(JSON.stringify({ node: on() }));
    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(false);
    expect(container.querySelector('output')?.textContent).toBe('null');
    expect(fireEvent.keyDown(document.body, { key: 'Escape' })).toBe(true); // nothing chosen: the page may leave
  });

  it('arrows reach every box from the start', () => {
    for (const g of [MACHINE, ...[3, 7, 11, 19, 23].map((x, i) => made(x, 6 + i * 3))]) for (const stage of [{ w: 1060, h: 590 }, { w: 500, h: 1400 }, { w: 1800, h: 500 }]) {
      const { nodes } = buildScene(g, stage).drawing;
      const seen = new Set([g.entry]), queue = [g.entry];
      while (queue.length) { const id = queue.shift() as string; for (const way of ['up', 'down', 'left', 'right'] as Way[]) { const to = nearest(nodes[id], nodes, way, id); if (to && !seen.has(to)) { seen.add(to); queue.push(to); } } }
      expect(seen.size).toBe(g.nodes.length);
    }
  });

  it('marks the changes a check names on the lines, on a folded node and in the text, and stops again', () => {
    const { container, getByText, getByRole } = page({ ...RECORD, checks: [{ key: 'tests', tone: 'warn', title: 'Tested changes', text: 'One is not tested.', nodes: [], marks: [{ edge: 'chase>attackClose enough', say: 'Not tested', grave: true }, { edge: 'idle>deadHealth is zero', say: 'Only its rule is checked', grave: false }] }] });
    const marked = () => [...container.querySelectorAll('[data-edge][data-mark]')].map((x) => x.textContent?.replace(/[^a-z ]/gi, '').trim());
    expect(marked()).toEqual([]);
    fireEvent.click(getByText('Mark which ones'));
    expect(marked()).toEqual(['Close enough']);
    expect(container.querySelector('[data-node="dead"] [data-folded]')?.getAttribute('aria-label')).toBe('1 of the ways here: only its rule is checked');
    expect(getByRole('status').textContent).toContain('Not tested: 1');
    fireEvent.click(getByText('As text'));
    expect(container.querySelector('[data-testid="graph-text"]')?.textContent).toContain('Not tested');
    fireEvent.click(getByText('Stop marking them'));
    expect(container.querySelector('[data-testid="graph-text"]')?.textContent).not.toContain('Not tested');
  });

  it('keeps the reading column when a conversation is switched to Details, and after a node is closed', () => {
    const { container, getByText } = page({ ...RECORD, form: 'dialogue', graph: TALK });
    const wide = () => container.querySelector('[data-wide]') !== null;
    fireEvent.click(getByText('Details'));
    expect(wide()).toBe(false);
    expect(container.textContent).toContain('At a glance');
    fireEvent.click(getByText('Wide'));
    expect(wide()).toBe(true);
    fireEvent.click(container.querySelector('[data-node="hello"]') as Element);
    fireEvent.click(getByText('Details'));
    fireEvent.click(getByText('Close'));
    expect(wide()).toBe(false);
  });

  it('counts a talk without marked speakers as it is drawn, never as 0 lines', () => {
    const head = (graph: GraphDoc) => page({ ...RECORD, form: 'dialogue', graph }).container.querySelector('[data-role="graph-head"]')?.textContent ?? '';
    const plainTalk = head(doc([node('a', { role: 'entry' }), node('b', { role: 'end' })], [edge('a', 'b')]));
    expect(plainTalk).toMatch(/2\s*Lines and outcomes/);
    expect(plainTalk).toMatch(/1\s*Branches/);
    cleanup();
    expect(head(doc([node('a', { speaker: 'Vael' }), node('b', { role: 'end' })], [edge('a', 'b', 'Follow', 'choice')]))).toMatch(/1\s*Lines.*1\s*Answers/);
  });

  it('says its state first and lists the production steps with their reasons', () => {
    const { container } = page(RECORD);
    const status = container.querySelector('[data-role="record-status"]')?.textContent ?? '';
    expect(status).toContain('Partial');
    expect(status).toContain('1 of 2 steps done');
    expect(status).toContain('Next: Test Gate.');
    expect(container.querySelector('[data-role="l2-production"]')?.textContent).toContain('The engine test is not built yet.');
    expect(container.textContent).not.toContain('Not started');
  });

  it('numbers a ruler with the last frame on it', () => {
    expect(rulerOf(30)).toEqual([0, 5, 10, 15, 20, 25, 30]);
    expect(rulerOf(52).at(-1)).toBe(52);
    expect(rulerOf(400).length).toBeLessThan(13);
  });
});
