/** Shared parts of the record pages: the scroll box, an enemy's thumbnails and the combat sheet of a unit. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { liveKeys, shortcutsFor } from '@/components/floor/keys';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import ProofTabs, { detailStats } from '@/components/floor/l2/ProofTabs';
import { human } from '@/components/floor/l2/parts';
import { magnify } from '@/components/floor/l2/MediaView';
import { ScrollBox } from '@/components/floor/l2/ScrollBox';
import { Bench } from '@/components/floor/l2/asset/Bench';
import { LineUp } from '@/components/floor/l2/asset/LineUp';
import { Design } from '@/components/floor/l2/audio/Design';
import { Script, TakeTiles } from '@/components/floor/l2/audio/Takes';
import EnemyPage from '@/components/floor/l2/enemy';
import { AffixSlots } from '@/components/floor/l2/item/Build';
import { Peers } from '@/components/floor/l2/item/Peers';
import { Defence } from '@/components/floor/l2/enemy/Attacks';
import { Figures } from '@/components/floor/l2/enemy/Figures';
import { Compare } from '@/components/floor/l2/encounter/Combo';
import { EconomyPage } from '@/components/floor/l2/StoryPages';
import type { Combo } from '@/lib/floor/model/l2/encounter';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import type { AudioItem, ScriptLine, SoundDesign, Take } from '@/lib/floor/model/l2/audio';
import type { EnemyItem } from '@/lib/floor/model/l2/enemy';
import type { ItemItem } from '@/lib/floor/model/l2/item';
import type { MediaItem } from '@/lib/floor/types';

afterEach(cleanup);
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const motion = (reduced: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));

describe('the "More" button of a scroll box', () => {
  it('scrolls without motion for someone who asked for none', () => {
    let measure = () => {};
    vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { measure = f; } observe() {} disconnect() {} });
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(500);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(100);
    const press = (reduced: boolean) => {
      motion(reduced);
      const { container } = render(<ScrollBox name="The notes">Text</ScrollBox>);
      act(() => measure());
      const scrollBy = vi.fn();
      (container.querySelector('[role="region"]') as HTMLElement).scrollBy = scrollBy;
      fireEvent.click(container.querySelector('button') as HTMLElement);
      cleanup();
      return (scrollBy.mock.calls[0]?.[0] as ScrollToOptions).behavior;
    };
    expect([press(false), press(true)]).toEqual(['smooth', 'auto']);
  });
});

const ctx = (item: object, key = 'e') => ({ source: fixtureSource, gameId: 'g', room: 'r', page: { gameId: 'g', key, item } as DeskContext['page'], dir: null, media: (p: string, o?: { w?: number }) => `/m/${p}${o?.w ? `?w=${o.w}` : ''}`, open: vi.fn(), dialog: vi.fn(), sources: vi.fn(), close: vi.fn() }) as unknown as DeskContext;

describe('the pictures of an enemy', () => {
  it('are small files under names of their own', () => {
    motion(false);
    const shot = (name: string) => ({ type: 'image', label: name, path: `${name}.png`, from: `game/${name}.png`, bytes: 10, w: 900, h: 900 });
    const item = { kind: 'enemy', l1: { node: 'r', id: 'e', name: 'Grunt' }, title: 'Grunt', attacks: [], figures: [], media: [shot('front'), shot('side'), shot('back')] } as unknown as EnemyItem;
    const { container } = render(<EnemyPage ctx={ctx(item)} item={item} />);
    const thumbs = [...container.querySelectorAll('button[aria-pressed]')].filter((b) => b.querySelector('img'));
    expect(thumbs.map((b) => b.getAttribute('aria-label'))).toEqual(['Show Front', 'Show Side', 'Show Back']);
    expect(thumbs.map((b) => b.querySelector('img')?.getAttribute('src'))).toEqual(['front', 'side', 'back'].map((n) => `/m/${n}.png?w=120`));
  });
});

describe('the combat sheet of a unit', () => {
  const sheet = (unit: object) => {
    const item = { kind: 'character', header: {}, pipeline: [], sheet: unit };
    const { container } = render(<ProofTabs ctx={ctx(item)} item={item as unknown as Parameters<typeof ProofTabs>[0]['item']} tab={null} setTab={vi.fn()} bus={{ get: () => 0, set: vi.fn(), subscribe: () => () => {} }} freezeOn={vi.fn()} />);
    const said = { heading: container.querySelector('h3')?.textContent, text: container.textContent ?? '', cells: [...container.querySelectorAll('summary > span')].map((x) => x.textContent) };
    cleanup();
    return said;
  };
  it('leaves out what is not stated instead of printing its unit alone', () => {
    const bare = sheet({ id: 'brute', phases: [{ id: 'rage' }], abilities: [{ id: 'slam', damage: 20, tell_s: 0.6 }] });
    expect(bare.heading).toBe('Brute');
    expect(bare.text).not.toMatch(/NaN|undefined/);
    expect(bare.text).toContain('Rage');
    expect(bare.cells).toEqual(['20', '0.6s', '\u2013', '\u2013', '\u2013']);
  });
  it('names a fight in the words of the enemy and arena pages', () => {
    const { text } = sheet({ id: 'brute', tells: { slam: 'raises both arms' }, abilities: [{ id: 'slam', damage: 20, tell_s: 0.6 }] });
    expect(text).toContain('MoveDamageWarningCan hitRangeCooldown');
    expect(text).toContain('Warnings');
    expect(text).not.toMatch(/Tell|Telegraph/);
    expect([human('tell_s'), human('hp')]).toEqual(['Warning \u00b7 s', 'Health']);
  });
  it('keeps every value that is stated', () => {
    const full = sheet({ id: 'brute', body: 'heavy', tier: 3, phases: [{ id: 'rage', hp_below: 0.5 }], abilities: [{ id: 'slam', damage: 20, tell_s: 0.6, active_s: 0.2, range_m: 3, cooldown_s: 0 }] });
    expect(full.heading).toBe('Brute · heavy · Tier 3');
    expect(full.text).toContain('Rage · below 50% health');
    expect(full.cells).toEqual(['20', '0.6s', '0.2s', '3m', '0s']);
  });
});

describe('the asset bench by keyboard', () => {
  const picture = { path: 'net.png', name: 'net.png', bytes: 10, w: 100, h: 50 };
  const item = { kind: 'asset', l1: { node: 'props', id: 'p', name: 'Net' }, title: 'Net', state: 'done', picture, siblings: [], checks: [], collection: { id: 'props', label: 'Props', count: 1 } };
  const draw = (over: object = {}) => { const it = { ...item, ...over } as unknown as AssetItem; return render(<Bench ctx={ctx(it, 'p')} item={it} ground="paper" onGround={vi.fn()} />).container; };
  const key = (k: string) => fireEvent.keyDown(document.body, { key: k });
  it('zooms with the keys of the maps and diagrams, and lists them', () => {
    motion(false);
    // The stage reports its scale once it is laid out.
    vi.stubGlobal('ResizeObserver', class { constructor(readonly f: () => void) {} observe() { this.f(); } disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(620);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(420);
    const c = draw();
    const scale = () => c.querySelector('output')?.textContent;
    const fit = () => [...c.querySelectorAll('button')].find((b) => b.textContent === 'Fit')?.getAttribute('aria-pressed');
    const start = Number.parseInt(scale() ?? '', 10);
    key('+');
    const near = Number.parseInt(scale() ?? '', 10);
    expect(near).toBeGreaterThan(start);
    expect(fit()).toBe('false');
    key('-');
    expect(Number.parseInt(scale() ?? '', 10)).toBeLessThan(near);
    key('0');
    expect(fit()).toBe('true');
    const view = liveKeys();
    expect(shortcutsFor(view, { has: view.has })[0]).toEqual({ title: 'On a picture', rows: [{ label: 'Zoom in', keys: ['+'] }, { label: 'Zoom out', keys: ['\u2212'] }, { label: 'Fit it to the page', keys: ['0'] }] });
  });
  it('lists no zoom where there is no picture to zoom', () => {
    motion(false);
    draw({ picture: undefined });
    const view = liveKeys();
    expect(shortcutsFor(view, { has: view.has }).map((g) => g.title)).not.toContain('On a picture');
  });
});

describe('the damage an enemy takes', () => {
  const draw = (d: object) => { const { container } = render(<Defence d={d as Parameters<typeof Defence>[0]['d']} />); const rows = [...container.querySelectorAll('[data-dir]')].map((x) => [x.getAttribute('data-dir'), x.querySelector('i')?.style.width, x.querySelector('em')?.textContent]); const text = container.textContent ?? ''; cleanup(); return { rows, text }; };
  it('draws a type it is immune to as a full bar, and keeps the bars of the others', () => {
    const { rows } = draw({ types: [{ type: 'Fire', mult: 0 }, { type: 'Cold', mult: 2 }, { type: 'Blunt', mult: 0.5 }] });
    expect(rows).toEqual([['hard', '50%', '0\u00d7 immune'], ['weak', '50%', '2\u00d7 weak'], ['hard', '50%', '0.5\u00d7 resists']]);
  });
  it('names no angle of armour that is not stated', () => {
    expect(draw({ front: 0.4, types: [] }).text).toContain('takes 40% of the damage.From');
    expect(draw({ front: 0.4, arcDeg: 120, types: [] }).text).toContain('takes 40% of the damage, across 120\u00b0.');
  });
});

describe('the line-up of a collection', () => {
  const box = (h: number) => {
    motion(false);
    vi.stubGlobal('ResizeObserver', class { constructor(readonly f: () => void) {} observe() { this.f(); } disconnect() {} });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(620);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(h);
  };
  const line = (zoom: number) => {
    const media = vi.fn((p: string, size?: { w?: number }) => `/m/${p}${size?.w ? `?w=${size.w}` : ''}`);
    const { container } = render(<LineUp siblings={[{ key: 'a', name: 'A', picture: { path: 'a.png', name: 'a', bytes: 1, w: 2000, h: 1000 } }]} current="a" ground="paper" zoom={zoom} onScale={vi.fn()} media={media} onOpen={vi.fn()} />);
    const src = container.querySelector('img')?.getAttribute('src');
    cleanup();
    return src;
  };
  it('reads a picture at the size it is drawn, and the full file from true pixels up', () => {
    box(420);
    expect([line(0.1), line(1), line(2)]).toEqual(['/m/a.png?w=200', '/m/a.png', '/m/a.png']);
  });
});

describe('the loupe', () => {
  it('names its steps by what they do: larger than the fit, not a share of the file\u2019s pixels', () => {
    motion(false);
    const c = ctx({});
    magnify(c, { type: 'image', label: 'Front', path: 'f.png', from: 'game/f.png', bytes: 10, w: 40, h: 40 } as MediaItem);
    const { container } = render(<>{vi.mocked(c.dialog).mock.calls[0][1]}</>);
    const steps = [...container.querySelectorAll('button[aria-pressed]')];
    expect(steps.map((b) => b.textContent)).toEqual(['Fit', '1.5\u00d7 fit', '2\u00d7 fit']);
    fireEvent.click(steps[2]);
    expect(steps.map((b) => b.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'true']);
  });
});

describe('the affix slots of an item', () => {
  const draw = (affixes: object, lines: object[] = []) => {
    const { container } = render(<AffixSlots item={{ tooltip: { lines }, affixes } as unknown as ItemItem} />);
    const out = { count: container.querySelector('h3, h2')?.parentElement?.textContent ?? '', slots: [...container.querySelectorAll('small + b')].map((x) => x.textContent), text: container.textContent ?? '' };
    cleanup();
    return out;
  };
  it('counts a rolled slot whose line nobody wrote as filled', () => {
    const { count, slots } = draw({ prefix: { used: 2, max: 3 }, suffix: { used: 0, max: 1 }, families: [] }, [{ role: 'prefix', text: '+10 life' }]);
    expect(slots).toEqual(['+10 life', 'Rolled, not described', 'Empty', 'Empty']);
    expect(count).toContain('2 of 4 filled');
  });
  it('does not say "0 of 0" when no number of slots is written', () => {
    const { text } = draw({ families: [] });
    expect(text).not.toContain('0 of 0');
    expect(text).toContain('How many affixes it may roll is not written yet.');
  });
});

describe('an item against one other', () => {
  it('says that the two agree in words that fit two', () => {
    const peers = { count: 2, stats: [], words: [{ label: 'Element', value: 'Fire', same: 2, of: 2 }, { label: 'Class', value: 'Heavy', same: 2, of: 4 }] };
    const { container } = render(<Peers item={{ slot: 'Ring', peers } as unknown as ItemItem} me="a" onOpen={vi.fn()} />);
    expect(container.textContent).toContain('Same as the other one');
    expect(container.textContent).toContain('Same as 1 of 3 others');
  });
});

describe('what a hover title used to keep to itself', () => {
  it('the rule that found a set of files is text above them', () => {
    motion(false);
    const set = (key: string, how: string) => ({ key, label: key, how, pictures: [{ path: `${key}.png`, name: key, bytes: 1, w: 4, h: 4 }] });
    const item = { kind: 'asset', l1: { node: 'props', id: 'p', name: 'Net' }, title: 'Net', state: 'done', siblings: [], checks: [], picture: { path: 'n.png', name: 'n', bytes: 1, w: 4, h: 4 }, sets: [set('numbered', 'Files with a running number.'), set('folder', 'Not all of it belongs to this item.')] } as unknown as AssetItem;
    const { container } = render(<Bench ctx={ctx(item, 'p')} item={item} ground="paper" onGround={vi.fn()} />);
    expect(container.textContent).toContain('Files with a running number.');
    expect(container.textContent).not.toContain('Not all of it');
    fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'folder1') as HTMLElement);
    expect(container.textContent).toContain('Not all of it belongs to this item.');
  });
  it('the notes on the parts and mixes of a score are on the page', () => {
    const design = { layers: [{ id: 'calm', name: 'Calm', note: 'While nobody hunts you.' }], parts: [{ id: 'str', name: 'Strings', note: 'Held notes, no melody.', on: { calm: 0.5 } }], moves: [] };
    const { container } = render(<Design design={design as unknown as SoundDesign} />);
    expect(container.textContent).toContain('Held notes, no melody.');
    expect(container.textContent).toContain('While nobody hunts you.');
    expect(container.querySelectorAll('th[title]').length).toBe(0);
  });
});

describe('the tier ladder of an item', () => {
  const tier = (t: string, opensAt: number) => ({ tier: t, opensAt, min: 1, max: 2 });
  it('has a column for every tier, also one the first family does not have', () => {
    const families = [{ name: 'Life', slot: 'prefix', tiers: [tier('T3', 1), tier('T1', 40)] }, { name: 'Speed', slot: 'suffix', tiers: [tier('T3', 5), tier('T2', 20)] }];
    const { container } = render(<AffixSlots item={{ tooltip: { lines: [] }, affixes: { prefix: { used: 0, max: 1 }, families } } as unknown as ItemItem} />);
    expect([...container.querySelectorAll('thead th')].map((x) => x.textContent)).toEqual(['Can roll', 'T3from level 1', 'T2from level 20', 'T1from level 40']);
    expect([...container.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].slice(1).map((x) => x.textContent))).toEqual([['1\u20132', 'none', '1\u20132'], ['1\u20132from level 5', '1\u20132', 'none']]);
  });
});

describe('the values of a record', () => {
  it('says so when none of them has a name here, instead of an empty page', () => {
    const said = (stats: object) => {
      const { container } = render(<>{detailStats({ stats } as unknown as Parameters<typeof detailStats>[0])}</>);
      const t = container.textContent ?? '';
      cleanup();
      return t;
    };
    expect(said({ zz_engine_id: 7 })).toContain('listed under Sources');
    expect(said({})).toContain('No values recorded.');
    expect(said({ damage: 7 })).toBe('Damage7');
  });
});

describe('the figures of an enemy against the others', () => {
  const draw = (others: { id: string; name: string; value: number }[]) => {
    const { container } = render(<Figures id="a" name="Brute" figures={[{ key: 'life', label: 'Life', value: 5, others }] as unknown as Parameters<typeof Figures>[0]['figures']} />);
    const t = container.textContent ?? '';
    cleanup();
    return t;
  };
  const me = { id: 'a', name: 'Brute', value: 5 };
  it('reads as words with one other enemy, and draws no range without any', () => {
    expect(draw([me, { id: 'b', name: 'Wisp', value: 2 }])).toContain('the other enemy');
    expect(draw([me, { id: 'b', name: 'Wisp', value: 2 }, { id: 'c', name: 'Imp', value: 3 }])).toContain('all 2 others');
    expect(draw([me])).toBe('Life5No other enemy has this figure.');
    expect(draw([])).toBe('Life5No other enemy has this figure.');
  });
});

describe('the lines and files of a sound', () => {
  const take = { id: 't1', name: 'halt_01', bytes: 10, durationS: 0.8, levelDb: -16 } as unknown as Take;
  const line = (id: string, over: object = {}) => ({ id, speaker: 'Guard', text: 'Halt.', ...over });
  it('a line nobody recorded says so where others can be played', () => {
    const { container } = render(<Script lines={[line('a', { take: 't1' }), line('b'), line('c', { draft: true })] as unknown as ScriptLine[]} takes={[take]} onPlay={vi.fn()} />);
    expect([...container.querySelectorAll('small')].map((x) => x.textContent)).toEqual(['0.8 s', 'Not recorded', 'Not recorded \u00b7 Draft text']);
  });
  it('leaves that to the sentence above when no line is recorded', () => {
    const { container } = render(<Script lines={[line('a'), line('b')] as unknown as ScriptLine[]} takes={[]} onPlay={vi.fn()} />);
    expect(container.textContent).not.toContain('Not recorded');
  });
  it('a file is announced with the length and level it shows', () => {
    const { container } = render(<TakeTiles item={{ takes: [take] } as unknown as AudioItem} onPlay={vi.fn()} />);
    expect(container.querySelector('button')?.getAttribute('aria-label')).toBe('Play halt_01, 0.8 s \u00b7 \u221216 dB');
  });
});

describe('a chain that is the only one of the game', () => {
  it('is drawn at a place, and compares with nothing', () => {
    const c = { weapon: 'Axe', seconds: 2, damagePerS: 30, strikes: ['Cut'], findings: [], figures: [], field: [{ id: 'a', name: 'Cleave', weapon: 'Axe', seconds: 2, damagePerS: 30, strikes: 1 }] };
    const { container } = render(<Compare c={c as unknown as Combo} id="a" name="Cleave" />);
    expect(container.innerHTML).not.toContain('NaN');
  });
});

describe('the line-up of a collection', () => {
  it('says how many of the collection have no picture to stand in it', () => {
    motion(false);
    const picture = { path: 'n.png', name: 'n', bytes: 1, w: 4, h: 4 };
    const draw = (bare: number) => {
      const siblings = [{ key: 'p', name: 'Net', picture }, { key: 'q', name: 'Oar', picture }, ...Array.from({ length: bare }, (_, i) => ({ key: `x${i}`, name: `X${i}` }))];
      const item = { kind: 'asset', l1: { node: 'props', id: 'p', name: 'Net' }, title: 'Net', state: 'done', siblings, checks: [], picture } as unknown as AssetItem;
      const { container } = render(<Bench ctx={ctx(item, 'p')} item={item} ground="paper" onGround={vi.fn()} />);
      fireEvent.click([...container.querySelectorAll('button')].find((b) => b.textContent === 'Line-up') as HTMLElement);
      const t = container.textContent ?? '';
      cleanup();
      return t;
    };
    expect(draw(3)).toContain('3 more have no picture');
    expect(draw(1)).toContain('1 more has no picture');
    expect(draw(0)).not.toContain('no picture');
  });
});

describe('the flows of the economy simulator', () => {
  it('a small flow is not drawn as none at all', () => {
    const row = (id: string, baseAmount: number, perHour: number) => ({ id, name: id, type: 'sink', baseAmount, perHour });
    const room = { source: 'sim', rows: [row('Candle', 0.5, 0.6), row('Toll', 5, 0.5), row('Ship', 1000, 3), row('Unset', 0, 4)], economy: [] };
    const item = { kind: 'economy', item: 'sink', l1: { node: 'economy', id: 'Toll', name: 'Toll' }, title: 'Toll', sources: [], record: { type: 'sink', baseAmount: 5, perHour: 0.5 } };
    const c = { ...ctx(item as never, 'Toll'), source: { peek: { l1: () => room }, l1: () => new Promise(() => {}) } } as unknown as DeskContext;
    const { container } = render(<EconomyPage ctx={c} item={item as unknown as Parameters<typeof EconomyPage>[0]['item']} />);
    const bars = [...container.querySelectorAll('button[class*="bar"]')].map((b) => b.textContent);
    expect(bars).toEqual(['Ship3,000 / h', 'Toll2.5 / h', 'Candle0.3 / h', 'UnsetNo amount set']);
  });
});
