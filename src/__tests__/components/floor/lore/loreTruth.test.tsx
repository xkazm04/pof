/** What the lore room claims: statuses, families, thread setups, links that lead nowhere, and figures no hole can fill. */
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import LoreBoard from '@/components/floor/lore/LoreBoard';
import { buildBoard, docMark } from '@/components/floor/lore/model';
import { FAMILY_NAME, familyOfKind, nextCell, placeFamily } from '@/components/floor/lore/words';
import { holeTitle } from '@/components/floor/lore/holes';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { forgetViews } from '@/components/floor/lore/session';
import { floorFixture } from '@/lib/floor/fixtures';
import type { Lore } from '@pof-std/contracts';

afterEach(() => { cleanup(); forgetViews(); });
const base = (): Lore => structuredClone(floorFixture('rtai').lore as Lore);
const withLore = (lore: Lore): FloorSource => ({ ...fixtureSource, lore: () => Promise.resolve({ ok: true, data: lore }) });
async function mount(source: FloorSource = fixtureSource, props: Partial<Parameters<typeof LoreBoard>[0]> = {}) {
  const r = render(<LoreBoard source={source} gameId="rtai" room="codex" onOpen={() => {}} {...props} />);
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  return r;
}
const reader = (c: HTMLElement) => c.querySelector('[data-role="lore-hole-reader"]');

describe('document status', () => {
  it('known words count in any case, with spaces or hyphens, and an approval is only what the document says', () => {
    for (const status of ['owner-approved', 'Owner Approved', 'APPROVED', 'final', 'Canon', 'locked'])
      expect(docMark([{ status }])).toEqual({ g: '\u2713', cls: 'ok', w: 'the document says it is approved' });
    expect(docMark([{ status: 'Game-Data' }]).cls).toBe('design');
  });
  it('an unknown status is shown in its own words and claims nothing', () => {
    const m = docMark([{ status: 'greenlit maybe' }]);
    expect(m.cls).toBe('other');
    expect(m.w).toContain('greenlit maybe');
    expect(m.w).not.toMatch(/proposal|approv/);
    expect(docMark([{ status: 'greenlit maybe' }, { status: 'draft' }]).cls).toBe('draft');
  });
});

describe('kinds', () => {
  it('lands common words where a person expects and an unknown kind under Others', () => {
    expect(['villain', 'Enemy Leader'].map(familyOfKind)).toEqual(['foes', 'foes']);
    expect(['hero', 'player'].map(familyOfKind)).toEqual(['souls', 'souls']);
    expect(['companion', 'friend', 'merchant'].map(familyOfKind)).toEqual(['allies', 'allies', 'allies']);
    expect(['monster', 'creature'].map(familyOfKind)).toEqual(['crowd', 'crowd']);
    expect(familyOfKind('weather system')).toBe('others');
    expect(FAMILY_NAME[placeFamily({ kind: 'forest' })]).toBe('Places of the story');
  });
  it('draws an unknown kind last, under Others', async () => {
    const L = base();
    L.characters[0].kind = 'weather system';
    const { container } = await mount(withLore(L));
    const heads = [...container.querySelectorAll('[data-sec="cast"] [role="rowheader"] > span')].map((x) => x.textContent);
    expect(heads.at(-1)).toBe('Others');
  });
});

describe('what is not recorded', () => {
  it('a thread with no setup is not recorded, never stated as missing', async () => {
    const L = base();
    L.threads[0].setup = [];
    const r = buildBoard(L).byKey.get(`thread:${L.threads[0].id}`);
    expect(r?.f.setup.state).toBe('unknown');
    expect(r?.miss).toBe(L.threads[0].payoffState === 'missing' ? 1 : 0);
    expect(nextCell({ keys: ['setup'], f: { setup: { state: 'unknown' } } })).toBe('Where it is planted is not recorded');
    expect(nextCell({ keys: ['payoff'], f: { payoff: { state: 'missing', tl: 'missing' } } })).not.toContain('document says');
  });
  it('a hole about an id that is not on the board says so', async () => {
    const L = base();
    L.gaps = [{ id: 'g1', kind: 'unwritten', title: 'Who is Nobody', about: { characters: ['nobody'] }, evidence: [] }];
    const { container } = await mount(withLore(L), { selection: { kind: 'hole', key: 'g1' } });
    expect(reader(container)?.textContent).toContain('not on this board');
    expect(reader(container)?.textContent).not.toContain('as a whole');
  });
  it('a hole whose title can not be said is named by its kind and where it is quoted', () => {
    const L = base();
    const source = L.gaps[0].evidence[0].source;
    const g = { id: 'g1', kind: 'unwritten' as const, title: 'intake_rules.json holds nothing', evidence: [{ source }] };
    const say = holeTitle(buildBoard(L), g);
    expect(say).toMatch(/^Something the story needs is not written yet \(.+\)$/);
  });
  it('a link to an entry that is gone says so with the room open behind it', async () => {
    const { container } = await mount(fixtureSource, { selection: { kind: 'cast', key: 'nobody' } });
    expect(container.querySelector('[data-role="lore-gone"]')).not.toBeNull();
    expect(container.querySelector('[data-board] [data-r]')).not.toBeNull();
    expect(reader(container)?.querySelector('[data-hole-id]')).not.toBeNull();
  });
});

describe('figures and presses', () => {
  it('a faction record carries no figure for holes', async () => {
    const L = base();
    const { container } = await mount(withLore(L), { selection: { kind: 'faction', key: `${L.factions[0].id}/record` } });
    expect(container.querySelector('[data-role="lore-record"] header')?.textContent).not.toMatch(/holes?/);
  });
  it('a press shows the rest of the quotes, with their number', async () => {
    const L = base();
    const c = L.characters[0];
    const x = { source: L.gaps[0].evidence[0].source, excerpt: 'More words.' };
    c.facets.identity.also = [x, x, x];
    const { container } = await mount(withLore(L), { selection: { kind: 'cast', key: c.id } });
    const sec = () => container.querySelector('[data-facet="identity"]');
    const n = () => sec()?.querySelectorAll('blockquote').length ?? 0;
    const before = n();
    const more = sec()?.querySelector('[data-role="lore-more-quotes"]');
    expect(more?.textContent).toBe('Show 2 more quotes');
    fireEvent.click(more as Element);
    expect(n()).toBe(before + 2);
  });
  it('the board says when the story was read', async () => {
    const { container } = await mount();
    expect(container.querySelector('header button[class]')).not.toBeNull();
    expect(container.textContent).toMatch(/Read from \d+ documents?, last on .*2026/);
  });
  it('pressing a gauge\u2019s missing while that filter is on does not turn it off', async () => {
    const { container } = await mount();
    const press = () => fireEvent.click(container.querySelector('[data-gauge="places"] button[aria-label*="missing"]') as Element);
    press(); press();
    expect(container.querySelector('[data-show="missing"]')?.getAttribute('aria-pressed')).toBe('true');
  });
  it('says why there is no button to a page when the index of pages fails', async () => {
    const { container } = await mount({ ...fixtureSource, l2Index: async () => ({ ok: false, error: 'locked' }) }, { selection: { kind: 'cast', key: 'rivet' } });
    expect(container.querySelector('[data-l2]')).toBeNull();
    expect(container.querySelector('[data-role="lore-no-pages"]')).not.toBeNull();
  });
});
