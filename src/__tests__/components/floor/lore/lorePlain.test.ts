import { describe, expect, it } from 'vitest';
import { buildBoard } from '@/components/floor/lore/model';
import { holeTitle, isInsider } from '@/components/floor/lore/holes';
import { plainName, plainNote, plainQuote } from '@/components/floor/lore/plain';
import { recordSteps } from '@/components/floor/lore/steps';
import { noteWords, quoteWords } from '@/components/floor/lore/cite';
import { nextCell } from '@/components/floor/lore/words';
import { askable } from '@/components/floor/lore/ask';
import { rowsInView } from '@/components/floor/lore/LoreGrid';
import { internalWords } from '@/lib/floor/read/internalWords';
import { floorFixture } from '@/lib/floor/fixtures';
import type { Lore } from '@pof-std/contracts';

const lore = (): Lore => structuredClone(floorFixture('rtai').lore as Lore);

describe('stored words, made readable', () => {
  it('a name keeps what its bracket says and loses the code word', () => {
    expect(plainName("turf_a's gang (unnamed placeholder faction)")).toBe('Unnamed placeholder faction');
    expect(plainName('Mixed blocks and turf_a (placeholder gang turf)')).toBe('Mixed blocks and placeholder gang turf');
    expect(plainName('The city (district_01, the one built district)')).toBe('The city (the one built district)');
    expect(plainName('Factory yard (Plant 9)')).toBe('Factory yard (Plant 9)');
  });
  it('a note loses the clause that needs a code word, nothing else', () => {
    expect(plainNote('one line of look; concept portrait art/cast/x.png')).toBe('one line of look');
    expect(plainNote('the owner moved King out of Act 1')).toBe('the owner moved King out of Act 1');
    expect(plainNote('the map kind rects are in bosses.json')).toBe('');
    expect(plainNote('a placement rule; the Toner Room is its own place (toner-room)', new Set(['toner-room']))).toBe('a placement rule; the Toner Room is its own place');
  });
  it('a quote marks what is left out, and is never shown empty', () => {
    expect(plainQuote('He stays silent (see notes/king.md). Then he laughs.')).toBe('He stays silent\u2026 Then he laughs.');
    expect(plainQuote('He stays silent.')).toBe('He stays silent.');
    expect(plainQuote('"yard_size_m": [')).toBeNull();
  });
});

describe('a hole in plain words', () => {
  const titled = (kind: string, title: string, about: Lore['gaps'][number]['about']) => {
    const L = lore();
    const g = { ...L.gaps[0], id: 'g', kind, title, about } as Lore['gaps'][number];
    L.gaps = [g];
    return holeTitle(buildBoard(L), g);
  };
  it('keeps a title that already reads well', () => {
    expect(titled('open-decision', 'Act 1 has no boss', {})).toBe('Act 1 has no boss');
  });
  it('says an insider title again from the events and rows the hole names', () => {
    const L = lore(), open = L.timeline.filter((t) => t.state !== 'written').slice(0, 2).map((t) => t.id);
    expect(titled('unwritten', 'Acts 2-4 are outline rows only (docs/quests/ does not exist)', { timeline: open })).toMatch(/^2 events in .+ have no scene written yet$/);
    expect(titled('unapproved', 'voice bibles are host proposals', { characters: [L.characters[0].id] })).toBe(`Drafts for ${L.characters[0].name} wait for your approval`);
  });
  it('with nothing to name, says so without a code word', () => {
    expect(titled('unwritten', 'The canon and entity registers are empty', {})).toBe('No story fact has been agreed as fixed yet: the list is empty');
    expect(titled('unwritten', 'intake_rules.json holds nothing', {})).toContain('Something the story needs is not written yet');
  });
});

it('no name, hole, note or quote of the document reaches the board with a code word in it', () => {
  const b = buildBoard(lore()), found: string[] = [];
  const see = (where: string, t: string | null | undefined) => { const w = t ? internalWords(t) : []; if (w.length) found.push(`${where}: ${w.join(', ')}`); };
  for (const g of b.lore.gaps) { const t = holeTitle(b, g); see(g.id, t); expect(isInsider(t), t).toBe(false); see(g.id, noteWords(g.note)); }
  for (const r of b.rows) {
    see(r.key, r.name);
    for (const k of r.keys) { see(`${r.key} ${k}`, noteWords(r.f[k].note)); see(`${r.key} ${k}`, plainQuote(quoteWords(r.f[k].excerpt ?? ''))); }
  }
  for (const t of b.ev) { see(t.id, t.label); see(t.id, noteWords(t.note)); see(t.id, plainNote(t.orderNote ?? '')); see(t.id, plainQuote(quoteWords(t.excerpt ?? ''))); }
  expect(found).toEqual([]);
});

describe('records', () => {
  it('step in the order the board shows them, with no wrap at the ends', () => {
    const L = lore(), b = buildBoard(L), order = { ord: 'story', fsort: null } as const;
    for (const [sec, kind] of [['cast', 'cast'], ['places', 'place'], ['threads', 'thread'], ['factions', 'faction']] as const) {
      const shown = rowsInView(b, 'all', '', order, null).filter((r) => r.sec === sec).map((r) => r.id);
      const walked: string[] = [];
      for (let key: string | undefined = shown[0]; key;) { walked.push(key.replace(/\/record$/, '')); key = recordSteps(L, kind, key)?.next?.key; }
      expect(walked).toEqual(shown);
      expect(recordSteps(L, kind, shown[0])?.prev).toBeUndefined();
    }
    expect(recordSteps(L, 'event', 'x')).toBeNull();
  });
  it('say what comes next, and ask for nothing when only unknown cells are open', () => {
    const f = (a: string, z: string) => ({ keys: ['identity', 'look'], f: { identity: { state: a }, look: { state: z } } }) as Parameters<typeof nextCell>[0];
    expect(nextCell(f('partial', 'missing'))).toBe('Next: Look, which a document says is missing');
    expect(nextCell(f('partial', 'unknown'))).toBe('Next: Identity, started but not finished');
    expect(nextCell(f('done', 'unknown'))).toBe('No document covers Look');
    expect(nextCell(f('done', 'done'))).toBe('Everything about it is written');
    const b = buildBoard(lore());
    for (const r of b.rows) if (r.states.every((x) => x === 'done' || x === 'unknown') && !b.lore.gaps.some((g) => b.holeRows.get(g.id)?.rows.includes(r.n))) expect(askable(b, r)).toBe(false);
  });
});
