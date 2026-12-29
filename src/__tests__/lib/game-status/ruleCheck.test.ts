import { describe, expect, it } from 'vitest';
import { checkRules, type RuleRecord } from '@/lib/game-status/ruleCheck';
import { RuleSchema, type Rule } from '@/lib/game-status/ruleShape';

const rule = (must: Rule['must'], where?: Rule['where']) => RuleSchema.parse({ id: 'law', title: 'A design rule', collection: 'items', must, where });
const rec = (id: string, extra?: Partial<RuleRecord>): RuleRecord => ({ id, name: id, ...extra });
const link = (id: string, collection = 'items') => ({ id, collection });
const run = (must: Rule['must'], records: RuleRecord[], where?: Rule['where']) =>
  checkRules([rule(must, where)], { collections: [{ id: 'items', records }] })[0];

describe('the design rule shape', () => {
  it('defaults the weight and rejects extra keys, invalid paths, ambiguous filters and bad bounds', () => {
    const base = rule({ kind: 'count', min: 1 });
    expect(base.weight).toBe('must');
    expect(RuleSchema.safeParse({ ...base, extra: true }).success).toBe(false);
    for (const must of [
      { kind: 'has', path: 'parts.test' }, { kind: 'has', path: 'data..x' }, { kind: 'has', path: 'data.stats[0]' },
      { kind: 'total', path: 'data.damage' }, { kind: 'links-to', to: 'items', min: 2, max: 1 }, { kind: 'one-of', path: 'tags', values: [] },
    ]) expect(RuleSchema.safeParse({ ...base, must }).success).toBe(false);
    expect(RuleSchema.safeParse({ ...base, where: [{ path: 'tags', has: false, is: ['x'] }] }).success).toBe(false);
  });
});

describe('checking a design', () => {
  it('checks presence, strict numbers, list entries and normalized uniqueness', () => {
    const records = [rec('a', { name: ' Sword ', tags: ['fire', 'fast'], data: { damage: 120 } }),
      rec('b', { name: 'sword', tags: ['fast'], data: { damage: '10' } }), rec('c')];
    expect(run({ kind: 'has', path: 'tags' }, records).broken.map((f) => f.id)).toEqual(['c']);
    expect(run({ kind: 'number', path: 'data.damage', max: 100 }, records)).toMatchObject({
      state: 'broken', checked: 1, broken: [{ id: 'a', what: 'damage is 120, the rule allows at most 100' }], unknown: [{ id: 'b' }, { id: 'c' }],
    });
    expect(run({ kind: 'one-of', path: 'tags', values: ['fast'] }, records)).toMatchObject({ broken: [{ id: 'a' }], unknown: [{ id: 'c' }] });
    expect(run({ kind: 'unique', path: 'name' }, records).broken.map((f) => f.id)).toEqual(['a', 'b']);
  });

  it('filters lists and still reports unreadable rows in collection order', () => {
    const records = [rec('a', { tags: ['heavy', 'iron'] }), rec('b', { unreadable: true }), rec('c', { tags: ['light'] })];
    expect(run({ kind: 'number', path: 'data.damage', min: 1 }, records, [
      { path: 'tags', is: ['iron'] }, { path: 'tags', not: ['light'] }, { path: 'summary', has: false },
    ])).toMatchObject({ state: 'unknown', checked: 0, unknown: [{ id: 'a' }, { id: 'b' }] });
    expect(run({ kind: 'has', path: 'name' }, []).state).toBe('unknown');
    expect(run({ kind: 'count', max: 0 }, []).state).toBe('holds');
  });

  it('judges each group and refuses to treat an unknown or negative contribution as zero', () => {
    const records = [rec('a', { tags: ['fire', 'ice'], data: { damage: 120 } }), rec('b', { tags: ['fire'] }), rec('c')];
    expect(run({ kind: 'total', path: 'data.damage', max: 100, by: 'tags' }, records)).toMatchObject({
      checked: 1, broken: [{ group: 'fire' }, { group: 'ice' }], unknown: [{ id: 'c' }],
    });
    expect(run({ kind: 'total', path: 'data.damage', max: 100 }, [
      records[0], records[1], rec('d', { data: { damage: -1 } }),
    ]).state).toBe('unknown');
    expect(run({ kind: 'count', max: 1, by: 'tags' }, records.slice(0, 2)).broken).toMatchObject([{ group: 'fire' }]);
    expect(run({ kind: 'count', min: 2 }, [rec('a'), rec('b', { unreadable: true })]).state).toBe('unknown');
  });

  it('deduplicates links, handles unknown targets and checks reverse links and linked values', () => {
    const records = [rec('a', { links: [link('b'), link('b'), link('missing')], data: { n: 1 } }), rec('b', { data: { n: 5 } })];
    const fromA = [{ path: 'name', is: ['a'] }];
    expect(run({ kind: 'links-to', to: 'items' }, records, fromA).state).toBe('holds');
    expect(run({ kind: 'links-to', to: 'items', min: 2 }, records, fromA).state).toBe('unknown');
    expect(run({ kind: 'links-to', to: 'items', min: 3 }, records, fromA).state).toBe('broken');
    expect(run({ kind: 'linked-from', from: 'items', where: fromA, min: 1, max: 1 }, records, [{ path: 'name', is: ['b'] }]).state).toBe('holds');
    expect(run({ kind: 'beside', path: 'data.n', is: '>', to: 'items', other: 'data.n' }, records, fromA).state).toBe('broken');
    expect(run({ kind: 'beside', path: 'data.n', is: '<', to: 'items', other: 'data.n' }, records, fromA).state).toBe('unknown');
  });

  it('decides outgoing bounds even when the linked collection is absent', () => {
    const records = [rec('none'), rec('one', { links: [link('missing', 'effects')] })];
    expect(run({ kind: 'links-to', to: 'effects' }, records)).toMatchObject({
      broken: [{ id: 'none' }], unknown: [{ id: 'one' }],
    });
    expect(run({ kind: 'links-to', to: 'effects', max: 1 }, records).state).toBe('holds');
  });

  it('reports both a failed comparison and a missing linked number', () => {
    const records = [rec('a', { links: [link('b'), link('c')], data: { n: 1 } }), rec('b', { data: { n: 5 } }), rec('c')];
    expect(run({ kind: 'beside', path: 'data.n', is: '>', to: 'items', other: 'data.n' }, records, [{ path: 'name', is: ['a'] }])).toMatchObject({
      state: 'broken', broken: [{ id: 'a' }], unknown: [{ id: 'a' }],
    });
  });

  it('reports no readable matches alongside unreadable records', () => {
    expect(run({ kind: 'has', path: 'name' }, [rec('a', { unreadable: true })])).toMatchObject({
      unknown: [{ id: 'a' }, { what: 'No records matched the rule' }],
    });
  });

  it('gives one finding for a branching cycle graph with two links per record', () => {
    const records = Array.from({ length: 10_000 }, (_, i) => rec(String(i), {
      links: i < 9998 ? [link(String(i + 1)), link(String(i + 2))] : [],
    }));
    // A small cyclic portion already has thousands of simple cycles.
    records[20].links = [link('0')];
    records[19].links = [link('20')];
    const start = performance.now();
    const rules = Array.from({ length: 200 }, (_, i) => rule(i === 0 ? { kind: 'no-circle' } : { kind: 'links-to', to: 'items', max: 5 }));
    const [result] = checkRules(rules, { collections: [{ id: 'items', records }] });
    expect(performance.now() - start).toBeLessThan(2000);
    expect(result.broken).toHaveLength(1);
    expect(result.broken[0].records).toHaveLength(21);
  });

  it('finds whole words in nested text and part notes', () => {
    const records = [rec('a', { summary: 'placeholderish' }),
      rec('b', { data: { text: [{ note: 'A PLACEHOLDER.' }] } }),
      rec('c', { parts: { draft: { state: 'todo', note: 'placeholder!', by: 'agent', at: '' } } })];
    expect(run({ kind: 'never-says', words: ['placeholder', 'tmp+'] }, records).broken.map((f) => f.id)).toEqual(['b', 'c']);
  });

  it('names one shortest circle for each group, and each link to itself', () => {
    const records = [rec('a', { links: [link('b'), link('c'), link('a')] }), rec('b', { links: [link('c')] }),
      rec('c', { links: [link('a')] }), rec('d', { links: [link('a')] }), rec('e', { links: [link('f')] }), rec('f', { links: [link('e')] })];
    expect(run({ kind: 'no-circle' }, records).broken.map((f) => f.what)).toEqual([
      'The links make a circle through a → a', 'The links make a circle through a → c → a', 'The links make a circle through e → f → e',
    ]);
  });

  it('ends for records that all name each other', () => {
    const ids = Array.from({ length: 300 }, (_, i) => `r${i}`);
    const { state, broken } = run({ kind: 'no-circle' }, ids.map((id) => rec(id, { links: ids.filter((other) => other !== id).map((other) => link(other)) })));
    expect([state, broken.length]).toEqual(['broken', 1]);
  });

  it('handles a deep chain and 200 rules over 10,000 records with five links without changing the inputs', () => {
    const records = Array.from({ length: 10_000 }, (_, i) => Object.freeze(rec(String(i), {
      links: Array.from({ length: Math.min(5, 9999 - i) }, (_, step) => link(String(i + step + 1))),
    })));
    const rules = Array.from({ length: 200 }, (_, i) => Object.freeze(rule(i === 0 ? { kind: 'no-circle' } : { kind: 'links-to', to: 'items', max: 5 })));
    Object.freeze(records);
    Object.freeze(rules);
    const start = performance.now();
    const results = checkRules(rules, { collections: [{ id: 'items', records }] });
    expect(performance.now() - start).toBeLessThan(2000);
    expect(results.every((r) => r.state === 'holds' && r.checked === records.length)).toBe(true);
  });
});
