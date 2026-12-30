import { GameIndex } from '@/components/floor/find/engine';
import { describe, expect, it } from 'vitest';
import { floorFixture } from '@/lib/floor/fixtures';
import { indexGame } from '@/components/floor/find/findIndex';
import { completions, findAll, homeSections, sectionsOf, tips } from '@/components/floor/find/groups';
import { canonDocs, coverageOf, headOf } from '@/components/floor/find/docs';
import { distance, norm } from '@/components/floor/find/text';
import { parseQuery } from '@/components/floor/find/query';
import { buildDocket } from '@/components/floor/hall/docket';
import { buildBoard } from '@/lib/floor/lore/model';
import { holeTitle } from '@/lib/floor/lore/holes';
import type { CanonRow } from '@/lib/series/wire';

const game = (id: 'rtai' | 'pof') => { const x = floorFixture(id); return indexGame({ gameId: id, l0: x.l0, l1: x.l1, l2Index: x.l2.index, lore: x.lore ?? null, hall: x.hall }); };
const rtai = game('rtai'), pof = game('pof');
const here = { gameId: 'rtai' };
const hits = (q: string, opts = {}) => findAll([rtai, pof], q, here, opts);
const docs = (q: string, opts = {}) => hits(q, opts).groups.flatMap((g) => g.docs);

describe('Find: what is indexed', () => {
  it('limits This game canon to source entries and applicable stands', () => {
    const ix = new GameIndex('rtai');
    const row: CanonRow = {
      id: 'outside', kind: 'fact', says: 'An outside warrant.', about: [], since: 'pof',
      weight: 'open', from: { game: 'pof', node: 'lore:warrant' }, quote: 'Warrant.', carry: {},
    };
    const rows: CanonRow[] = [
      row,
      { ...row, id: 'other', carry: { rtai: { entry: 'other', state: 'not expected', says: row.says } } },
      { ...row, id: 'source', from: { ...row.from, game: 'rtai' } },
      { ...row, id: 'applicable', carry: { rtai: { entry: 'applicable', state: 'not said', says: row.says } } },
    ];
    for (const _ of canonDocs(headOf('rtai', floorFixture('rtai').l0), { id: 'shore', title: 'The Shore' }, rows, ix.add)) { /* Consume the generator. */ }
    const hits = findAll([ix], 'warrant', here, { onlyHere: true, scope: 'canon' });
    expect(hits.groups.flatMap(({ docs }) => docs.map(({ id }) => id)).sort()).toEqual(['applicable', 'source']);
  });

  it('finds canon by name, outcome or the words that hold, once across the series', () => {
    const indexes = ['rtai', 'pof'].map((id) => {
      const ix = new GameIndex(id);
      for (const _ of canonDocs(headOf(id, floorFixture('rtai').l0), { id: 'shore', title: 'The Shore' }, [{
        id: 'flood', kind: 'event', says: 'The harbour flooded.', about: ['Seaforth'], since: 'rtai',
        weight: 'fixed', from: { game: 'rtai', node: 'event:flood' }, quote: 'The harbour was lost.',
        outcomes: [{ id: 'lost', says: 'The lighthouse crumbled.' }, { id: 'safe', says: 'The lighthouse held.' }],
        stands: 'all', carry: { [id]: { entry: 'flood', state: 'changed', says: 'The bay emptied.' } },
      }], ix.add)) { /* Consume the generator. */ }
      return ix;
    });
    for (const query of ['Seaforth', 'crumbled', 'emptied']) {
      const matches = findAll(indexes, query, here, { scope: 'canon' });
      expect(matches.total).toBe(1);
      expect(matches.groups[0].docs[0]).toMatchObject({ kind: 'canon', series: 'shore', id: 'flood' });
    }
  });
  it('rooms, records, lore and Hall matters, each with the place it opens', () => {
    expect([...new Set(rtai.docs.map((d) => d.kind))].sort()).toEqual(['area', 'hall', 'lore', 'row']);
    expect(rtai.docs.find((d) => d.kind === 'area' && d.id === 'characters')?.at).toEqual({ layer: 'room', room: 'characters' });
    expect(rtai.docs.find((d) => d.kind === 'hall')?.at.layer).toBe('hall');
    for (const d of rtai.docs.filter((x) => x.type === 'Thread' || x.type === 'Faction')) expect(d.at).toMatchObject({ room: 'codex', key: `${d.id}/record` });
    expect(rtai.docs.some((d) => d.type === 'Thread')).toBe(true);
    expect(rtai.docs.find((d) => d.kind === 'lore' && d.id === 'rivet')?.at).toEqual({ layer: 'item', room: 'codex', kind: 'cast', key: 'rivet' });
  });

  it('what waits for the owner is the Hall\u2019s own queue, game by game', () => {
    for (const id of ['pof', 'rtai', 'castra-clausa'] as const) {
      const x = floorFixture(id);
      const queue = buildDocket(x.hall, x.l0).entries.filter((e) => e.waiting).map((e) => e.id).sort();
      const ix = indexGame({ gameId: id, l0: x.l0, hall: x.hall });
      expect(ix.docs.filter((d) => d.waits).map((d) => d.id).sort()).toEqual(queue);
    }
  });

  it('a new draft on an answered decision is shown as the draft that waits, not as the answer', () => {
    const x = structuredClone(floorFixture('rtai'));
    const d = x.hall.decisions.find((y) => y.id === 'rtai:vision.feeling');
    if (!d) throw new Error('fixture draft missing');
    Object.assign(d, { answer: 'The old answer', proposal: 'The new draft' });
    const got = indexGame({ gameId: 'rtai', l0: x.l0, hall: x.hall }).docs.find((y) => y.id === d.id);
    expect([got?.draft, got?.answer]).toEqual(['The new draft', undefined]);
  });

  it('a hole has the board\u2019s name and what it asks, and is still found by the words that were stored', () => {
    const x = structuredClone(floorFixture('rtai')), lore = x.lore;
    if (!lore) throw new Error('fixture lore missing');
    const g = lore.gaps[0];
    g.title = 'The voice bible template for zebra is leaked';
    g.kind = 'open-decision';
    const ix = indexGame({ gameId: 'rtai', l0: x.l0, lore });
    const got = ix.docs.find((d) => d.type === 'Open hole' && d.id === g.id);
    expect(got?.name).toBe(holeTitle(buildBoard(lore), g));
    expect(got?.name).not.toContain('voice bible');
    expect(got?.sub).toBe('Needs your decision');
    expect(findAll([ix], 'zebra', here).groups.flatMap((y) => y.docs).map((d) => d.id)).toContain(g.id);
  });

  it('a record opens its own page whatever the kind the page index names, else its room', () => {
    const x = floorFixture('rtai');
    const enemies = x.l1.find((c) => c.node === 'enemies');
    const row = enemies?.rows[0];
    expect(row).toBeDefined();
    if (!row) return;
    expect(rtai.docs.find((d) => d.kind === 'row' && d.id === row.id && d.at.layer === 'room' && d.at.room === 'enemies')).toBeDefined();
    const ix = indexGame({ gameId: 'rtai', l0: x.l0, l1: x.l1, l2Index: { enemies: { [row.id]: [{ kind: 'enemy', key: `enemy:${row.id}` }] } } });
    expect(ix.docs.find((d) => d.id === row.id && d.type === 'Enemy')?.at).toEqual({ layer: 'item', room: 'enemies', kind: 'enemy', key: `enemy:${row.id}` });
  });
});

describe('Find: ranking', () => {
  it('the exact name first, in its room, open game first', () => {
    const g = hits('rivet').groups[0];
    expect(g.label).toBe('Characters');
    expect(g.docs[0]).toMatchObject({ name: 'Rivet', at: { layer: 'item', kind: 'character', key: 'rivet' } });
  });

  it('a room typed by name comes before its records', () => {
    expect(docs('characters')[0]).toMatchObject({ kind: 'area', name: 'Characters', g: 'rtai' });
  });

  it('part of a word, several words in any order, and words run together', () => {
    expect(docs('riv').some((d) => d.name === 'Rivet')).toBe(true);
    expect(docs('sword long', { onlyHere: false }).some((d) => /long ?sword/i.test(d.name))).toBe(true);
    const spaced = pof.docs.find((d) => /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(d.name) && d.kind === 'row');
    expect(docs(spaced?.name.replace(' ', '') ?? '').map((d) => d.name)).toContain(spaced?.name);
  });

  it('a misspelling is read as the nearest word, and says so', () => {
    const r = hits('rivit');
    expect(r.read).toEqual([{ from: 'rivit', to: 'rivet' }]);
    expect(r.groups[0].docs[0].name).toBe('Rivet');
    expect(hits('rivet').read).toEqual([]);
    expect(hits('qqzzxx').total).toBe(0);
  });

  it('distance counts a swap as one edit and accepts an unfinished word', () => {
    expect(distance('swrod', 'sword', 1)).toBe(1);
    expect(distance('skela', 'skeleton', 1, true)).toBe(1);
    expect(distance('sword', 'shield', 2)).toBe(3);
    expect(norm('K\u00E9rf\u2019s  SAW')).toBe('kerfs saw');
  });
});

describe('Find: filters', () => {
  it('states: unknown is never a gap', () => {
    const inc = docs('incomplete');
    expect(inc.length).toBeGreaterThan(0);
    for (const d of inc) expect(coverageOf(d).some((s) => s.state === 'missing' || s.state === 'partial')).toBe(true);
    for (const d of docs('missing:art')) expect(coverageOf(d).some((f) => /art/i.test(f.label) && f.state === 'missing')).toBe(true);
  });

  it('room, game, type and exact words', () => {
    expect(docs('in:characters').every((d) => d.where === 'Characters')).toBe(true);
    expect(docs('game:pof').every((d) => d.g === 'pof')).toBe(true);
    expect(docs('type:decision').every((d) => d.type === 'Decision')).toBe(true);
    expect(docs('', { onlyHere: true, scope: 'area' }).every((d) => d.g === 'rtai' && d.kind === 'area')).toBe(true);
    expect(parseQuery('in:"boss arenas" "dead line" missing')).toEqual({ words: ['dead', 'line'], phrases: ['dead line'], filters: [{ by: 'in', value: 'boss arenas' }, { by: 'state', state: 'missing', facet: '' }] });
  });

  it('completes the filter being typed, and stops once it is whole', () => {
    const c = completions('rivet in:c', [rtai, pof], 'rtai');
    expect(c.length).toBeGreaterThan(1);
    expect(c).toContainEqual(expect.objectContaining({ is: 'filter', query: 'rivet in:characters ' }));
    // Only one room starts like this: the list already holds its records, so nothing stands before them.
    expect(completions('rivet in:cha', [rtai, pof], 'rtai')).toEqual([]);
    expect(completions('in:characters', [rtai], 'rtai')).toEqual([]);
    expect(completions('rivet', [rtai], 'rtai')).toEqual([]);
  });

  it('every tip has an answer', () => {
    for (const t of tips(rtai, 'Characters', [{ id: 'pof', title: 'PoF' }])) expect(findAll([rtai, pof], t.query, here).total, t.query).toBeGreaterThan(0);
  });
});

describe('Find: three letters', () => {
  const ix = (...names: string[]) => { const g = new GameIndex('x'); names.forEach((name, i) => g.add({ kind: 'row', g: 'x', gameTitle: 'X', id: `r${i}`, name, sub: '', type: 'Item', at: { layer: 'room', room: 'items' }, where: 'Items' }, { path: [] })); return g; };
  const names = (g: GameIndex, q: string) => findAll([g], q, { gameId: 'x' }).groups.flatMap((r) => r.docs.map((d) => d.name));
  it('one letter off counts only when nothing else matches, and a dropped letter before a wrong one', () => {
    const g = ix('Iron Sword', 'Urn', 'Long Bow');
    expect(names(g, 'irn')).toEqual(['Iron Sword']);
    expect(findAll([g], 'irn', { gameId: 'x' }).read).toEqual([{ from: 'irn', to: 'iron' }]);
    expect(names(g, 'irn swrod')).toEqual(['Iron Sword']);
    expect(names(g, 'urn')).toEqual(['Urn']);
    expect(names(g, 'bwo')).toEqual(['Long Bow']);
    expect(names(ix('Iron Sword', 'Irncast Mail'), 'irn')).toEqual(['Irncast Mail']);
    expect(names(g, 'zq')).toEqual([]);
  });
});

describe('Find: the list', () => {
  it('shows a few of each group with the whole count, and all of them when asked', () => {
    const r = hits('incomplete');
    const short = sectionsOf(r, new Set());
    const more = short.find((s) => s.items.some((i) => i.is === 'more' && i.group === s.key));
    expect(more).toBeDefined();
    if (!more) return;
    const all = sectionsOf(r, new Set([more.key])).find((s) => s.key === more.key);
    expect(all?.items.length).toBeGreaterThan(more.items.length);
    expect(all?.items.every((i) => i.is === 'hit')).toBe(true);
  });

  it('before typing: recent places, what waits for the owner, every room', () => {
    const recent = rtai.docs.filter((d) => d.name === 'Rivet').slice(0, 1);
    const s = homeSections(rtai, recent, '');
    expect(s[0].key).toBe('recent');
    expect(s[s.length - 1]).toMatchObject({ key: 'rooms' });
    expect(s[s.length - 1].items.length).toBe(floorFixture('rtai').l0.areas.length);
  });
});
