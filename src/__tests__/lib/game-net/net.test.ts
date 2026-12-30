import { describe, expect, it } from 'vitest';
import { affects } from '@/lib/game-net/affects';
import { buildNet, type NetEdge, type NetNode } from '@/lib/game-net/net';
import { stale } from '@/lib/game-net/stale';
import { briefText, matchBrief, renderBrief } from '@/lib/game-net/brief';

const n = (id: string, extra: Partial<NetNode> = {}): NetNode => ({ id, kind: 'record', name: id, text: '', ...extra });
const e = (from: string, to: string, how: NetEdge['how'] = 'links'): NetEdge => ({ from, to, how, why: 'Because it uses it' });
const at = (day: number) => '2026-01-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';

describe('the game net', () => {
  it('adds a speaks-of hint for standalone सरकार and skips names embedded in words', () => {
    const government = n('government', { name: 'सरकार', text: 'सरकार' });
    const treaty = n('treaty', { text: 'नई (सरकार) ने संधि की। सरकार।' });
    const nonMatches = [
      n('empty'),
      n('suffix', { text: 'एक सरकारी सूचना आई।' }),
      n('prefix', { text: 'अर्धसरकार' }),
      n('astral-letter', { text: '𐐀सरकार सरकार𐐀' }),
      n('unknown', { text: 'संसद' }),
    ];
    const net = buildNet([government, treaty, ...nonMatches], []);
    expect(net.edges).toEqual([
      { from: 'treaty', to: 'government', how: 'speaks-of', why: 'Names सरकार in its text' },
    ]);
    expect(net.lost).toEqual([]);
  });

  it('keeps lost references, whole-name hints and unreadable nodes in a stable order', () => {
    const nodes = [n('source', { text: 'Stormguard, forge keeper, Amulet Chain, amber coin, Foil.' }),
      n('one', { name: 'Forge Keeper' }), n('two', { name: 'Storm' }), n('three', { name: 'Amulet Chain' }),
      n('four', { name: 'Amber Coin' }), n('five', { name: 'amber coin' }), n('six', { name: 'Foil' }),
      n('unreadable', { unreadable: true, text: 'Forge Keeper' })];
    const edges = [e('source', 'missing'), e('source', 'three'), e('unreadable', 'one')];
    const net = buildNet(nodes, edges);
    expect(net).toEqual(buildNet([...nodes].reverse(), [...edges].reverse()));
    expect(net.edges).toEqual([
      { from: 'source', to: 'five', how: 'speaks-of', why: 'Names amber coin in its text (shared name)' },
      { from: 'source', to: 'four', how: 'speaks-of', why: 'Names Amber Coin in its text (shared name)' },
      { from: 'source', to: 'one', how: 'speaks-of', why: 'Names Forge Keeper in its text' }, e('source', 'three'),
    ]);
    expect(affects(net, ['five']).affected).toEqual([expect.objectContaining({ node: 'source', sure: false })]);
    expect(net.lost).toEqual([{ from: 'source', to: 'missing', why: edges[0].why }]);
  });

  it('walks backwards, prefers a sure shortest route, stops at records reached through rules and ends cycles', () => {
    const nodes = ['start', 'hint', 'sure', 'both', 'guess', 'rule', 'ruled', 'beyond'].map((id) => n(id));
    const graph = buildNet(nodes, [e('hint', 'start', 'speaks-of'), e('sure', 'start'), e('both', 'hint'), e('both', 'sure'),
      e('guess', 'hint'), e('start', 'both'), e('rule', 'start', 'decided-by'), e('ruled', 'rule', 'governed-by'), e('beyond', 'ruled')]);
    const r = affects(graph, ['start', 'unknown']);
    expect(r.unknown).toEqual(['unknown']);
    expect(r.affected.find((row) => row.node === 'both')).toMatchObject({ sure: true, steps: 2, way: [{ to: 'sure' }, { to: 'start' }] });
    expect(r.affected.find((row) => row.node === 'guess')?.sure).toBe(false);
    expect(r.affected.map((row) => row.node)).toEqual(expect.arrayContaining(['rule', 'ruled']));
    expect(r.affected.map((row) => row.node)).not.toContain('beyond');
    expect(affects(graph, ['start'], { depth: 1, most: 1 })).toMatchObject({ more: 2, affected: [{ steps: 1 }] });
  });

  it('counts missing dates once per source and sets aside guesses, governance and files', () => {
    const net = buildNet([n('x', { at: at(1) }), n('y', { at: at(2) }), n('z', { at: at(3) }), n('u'), n('w')],
      [e('x', 'y'), e('x', 'z', 'told-in'), e('u', 'x'), e('u', 'z'), e('w', 'x', 'uses-file'), e('w', 'z', 'governed-by'), e('w', 'y', 'speaks-of')]);
    expect(stale(net, {})).toMatchObject({ notKnown: 1, stale: [{ node: 'x', since: at(2), because: [{ node: 'y' }, { node: 'z' }] }] });
    expect(stale(net, { x: at(2) }).stale).toMatchObject([{ node: 'x', since: at(3), because: [{ node: 'z' }] }]);
    expect(stale(net, { x: at(3) }).stale).toEqual([]);
  });

  it('names short and shared names in task matching, retaining both possible subjects', () => {
    const nodes = [n('record:cast/mara', { name: 'Mara' }), n('lore:characters/mara', { name: 'Mara', kind: 'lore' })];
    expect(matchBrief(buildNet(nodes, []), 'Ask about Mara', [])).toMatchObject({ matched: 'named', nodes: expect.arrayContaining(nodes) });
  });

  it('keeps the brief deterministic, redacts local paths and reports what it cannot fit', () => {
    const parts = [{ part: 'Nodes', ask: '/api/games/demo/records', items: [
      'The first sentence. A file at C:/Users/Example/private.txt. ' + 'An oversized sentence '.repeat(130) + '.',
      'The second node.',
    ] }, { part: 'Rules', ask: '/api/games/demo/rules', items: ['Follow the rule.'] }];
    const a = renderBrief(parts, 500);
    expect(a).toEqual(renderBrief(parts, 500));
    expect(a.text.length).toBeLessThanOrEqual(2000);
    expect(a.text).toContain('The first sentence.');
    expect(a.text).not.toContain('Users/Example');
    expect(a.text).not.toContain('An oversized sentence');
    expect(a.text).toContain('2 more. GET /api/games/demo/records');
    expect(a.left).toEqual([{ part: 'Nodes', ask: '/api/games/demo/records', count: 2 }]);
  });

  it('redacts a traversal path embedded in prose and keeps game-relative references', () => {
    const text = briefText('Read assets/../../private.txt. Use assets/notes.txt.');
    expect(text).not.toContain('assets/..');
    expect(text).not.toContain('private.txt');
    expect(text).toContain('assets/notes.txt');
  });

  it('builds a 10,000-node net with five links per record in under three seconds', () => {
    const nodes = Array.from({ length: 10_000 }, (_, i) => n('record:things/' + i, {
      name: 'सरकार ' + i,
      text: 'सरकारी ' + ((i + 7) % 10_000) + ' mentions सरकार ' + ((i + 6) % 10_000) + '.',
    }));
    const edges = nodes.flatMap((node, i) => Array.from({ length: 5 }, (_, j) => e(node.id, nodes[(i + j + 1) % nodes.length].id)));
    const start = performance.now();
    const net = buildNet(nodes, edges);
    expect(performance.now() - start).toBeLessThan(3000);
    expect(net).toMatchObject({ lost: [] });
    const hints = net.edges.filter(({ how }) => how === 'speaks-of');
    expect(net.edges).toHaveLength(60_000);
    expect(hints).toHaveLength(10_000);
    expect(hints.filter(({ from, to }) => {
      const index = Number(from.slice('record:things/'.length));
      return to !== nodes[(index + 6) % nodes.length].id;
    })).toEqual([]);
  });
});


it('retains the first shortest path for descendants whose own edge makes both paths unsure', () => {
  const net = buildNet(['root', 'a', 'b', 'join', 'child'].map((id) => n(id)), [
    e('a', 'root', 'speaks-of'), e('b', 'root'), e('join', 'a'), e('join', 'b'), e('child', 'join', 'speaks-of'),
  ]);
  const { affected } = affects(net, ['root']);
  expect(affected.find((row) => row.node === 'join')).toMatchObject({ sure: true, way: [{ to: 'b' }, { to: 'root' }] });
  expect(affected.find((row) => row.node === 'child')).toMatchObject({ sure: false, way: [{ to: 'join' }, { to: 'a' }, { to: 'root' }] });
});
