import { describe, expect, it } from 'vitest';
import { buildBoard } from '@/components/floor/lore/model';
import { rankHoles } from '@/components/floor/lore/rank';
import { citeIndex, citeOf, noteWords, quoteWords } from '@/components/floor/lore/cite';
import { fromAddress, toAddress } from '@/components/floor/lore/select';
import { askForHole, askForRow } from '@/components/floor/lore/ask';
import { floorFixture } from '@/lib/floor/fixtures';
import type { Lore } from '@pof-std/contracts';

const lore = (): Lore => structuredClone(floorFixture('rtai').lore as Lore);

describe('which hole comes first', () => {
  it('holes about an unwritten event lead, earliest first, and every hole is listed once', () => {
    const b = buildBoard(lore()), ranked = rankHoles(b);
    expect(ranked.map((x) => x.gap.id).sort()).toEqual(b.lore.gaps.map((x) => x.id).sort());
    const story = ranked.filter((x) => x.group === 'story').map((x) => x.at);
    expect(story).toEqual([...story].sort((x, y) => x - y));
    story.forEach((i) => expect(b.ev[i].state).not.toBe('written'));
    const groups = ranked.map((x) => ['story', 'world', 'records'].indexOf(x.group));
    expect(groups).toEqual([...groups].sort());
  });
});

describe('a source, said for a person', () => {
  it('names the document and the line, and keeps the exact path', () => {
    const L = lore(), x = L.sources.find((y) => y.file !== 'status');
    expect(x).toBeDefined();
    if (!x) return;
    const c = citeOf(citeIndex(L), `${x.file}:12`);
    expect(c.words.endsWith('line 12')).toBe(true);
    expect(c.words).not.toContain('/');
    expect(c.path).toBe(`${x.file}:12`);
    expect(citeOf(citeIndex(L), 'other/unlisted-notes.md:3-9').words).toBe('Unlisted Notes \u00B7 lines 3\u20139');
  });
  it('drops table pipes and data dumps, and nothing else', () => {
    expect(quoteWords('| M4 | Kilohm | A yard |')).toBe('M4 \u00B7 Kilohm \u00B7 A yard');
    expect(quoteWords('He stays | silent')).toBe('He stays \u00B7 silent');
    expect(quoteWords('either/or, a|b')).toBe('either/or, a|b');
    expect(noteWords('two of nine lines. counts {"a": 1}')).toBe('Two of nine lines.');
  });
});

describe('addresses', () => {
  it('a row, its record and an event all come back from their own address', () => {
    const b = buildBoard(lore());
    const n = b.rows.findIndex((r) => r.sec === 'threads');
    for (const sel of [{ t: 'row', n } as const, { t: 'row', n, rec: true } as const, { t: 'ev', i: 2 } as const]) expect(fromAddress(b, toAddress(b, sel))).toEqual(sel);
    expect(fromAddress(b, { kind: 'thread', key: 'nobody/record' })).toBeNull();
  });
});

describe('the request for an agent', () => {
  it('names the hole, quotes its evidence and never asks the agent to decide', () => {
    const b = buildBoard(lore());
    for (const g of b.lore.gaps) {
      const text = askForHole(b, g.id, 'rtai');
      expect(text).toContain(g.title);
      if (g.kind === 'open-decision') expect(text).toContain('Do not decide it yourself');
    }
    const done = b.rows.find((r) => r.states.every((x) => x === 'done'));
    if (done && !b.lore.gaps.some((g) => b.holeRows.get(g.id)?.rows.includes(done.n))) expect(askForRow(b, done, 'rtai')).toBe('');
  });

  it('a row\u2019s request names the holes about it, each with its own rule', () => {
    const L = lore(), ties = buildBoard(L).holeRows;
    const tied = L.gaps.find((g) => ties.get(g.id)?.rows.length);
    if (!tied) throw new Error('fixture hole about a row missing');
    tied.kind = 'open-decision';
    const b = buildBoard(L);
    let decisions = 0;
    for (const r of b.rows) {
      for (const g of b.lore.gaps.filter((x) => b.holeRows.get(x.id)?.rows.includes(r.n))) {
        const text = askForRow(b, r, 'rtai');
        expect(text).toContain(g.title);
        if (g.kind === 'open-decision') { decisions++; expect(text).toContain('Do not decide it yourself'); }
      }
    }
    expect(decisions).toBeGreaterThan(0);
  });
});
