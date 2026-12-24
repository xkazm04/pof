/**
 * The rooms that are not collections: decisions open their own page, bookkeeping and internal ids stay out of the
 * copy, tech reads against its targets, spend says it is studio-wide, an empty room offers only what exists.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { EmptyRoom } from '@/components/floor/rooms/EmptyRoom';
import { EconomyLedger } from '@/components/floor/rooms/economy/EconomyLedger';
import { ReportView } from '@/components/floor/rooms/report/ReportView';
import { techModel } from '@/components/floor/rooms/report/techModel';
import { spendModel } from '@/components/floor/rooms/report/spendModel';
import { plainNote } from '@/components/floor/rooms/roomFacts';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL1 } from '@/lib/floor/types';

afterEach(() => { cleanup(); window.history.replaceState(null, '', '/'); });

const room = (node: string): FloorL1 => {
  const c = floorFixture('rtai').l1.find((x) => x.node === node);
  if (!c) throw new Error(`no fixture room ${node}`);
  return c;
};
const report = (c: FloorL1, info = 'all', q = '') => render(<ReportView collection={c} unmeasured={false} info={info} onInfo={vi.fn()} q={q} onQuery={vi.fn()} />).container;
const at = () => new URLSearchParams(window.location.search).get('at');
const base = { gameId: 'rtai', title: 'X', source: 's', real: true, kindHint: 'info', rows: [], facets: [] } as const;

const card = (key: string, title: string, state: string) => ({ title, key, body: `${title} ruling`, question: `${title}?`, state, source: `GET /api/games/rtai/status dimensions["${key}"]` });
const vision = (): FloorL1 => ({ ...base, node: 'vision', title: 'Vision', rows: [], facets: [], facts: [{ label: 'decisions shown', value: 4, source: 'status dimensions' }],
  cards: [card('vision.pitch', 'Pitch', 'proposed'), card('vision.goal', 'Goal', 'confirmed'), card('ship.price', 'Price', 'confirmed'), card('rights.name', 'Name', 'proposed'), card('ship.team', 'Team', 'proposed')] });

describe('info rooms', () => {
  it('vision: every decision opens its page, with no bookkeeping or route in the copy', () => {
    const c = report(vision());
    const cards = [...c.querySelectorAll<HTMLElement>('[data-role="l1-decision"]')];
    expect(cards.length).toBe(5);
    expect(c.textContent).not.toMatch(/decisions shown|GET \/api|vision\.pitch/);
    fireEvent.click(cards[0]);
    expect(at()).toBe('vision/dimension:vision.pitch');
  });

  it('a state from the mast filters, and says so', () => {
    const v = vision();
    const c = report(v, 'confirmed');
    expect(c.querySelectorAll('[data-role="l1-decision"]').length).toBe(2);
  });

  it('counts an area over the whole room, whatever the filter hides', () => {
    const c = report(vision(), 'confirmed');
    expect([...c.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['Vision1 of 2 settled, 1 shown', 'Production and release1 of 2 settled, 1 shown']);
  });

  it('rows are links the arrow keys can count, in reading order', () => {
    const c = report(vision());
    const rows = [...c.querySelectorAll<HTMLElement>('[data-pick]')];
    expect(rows.map((r) => r.dataset.pick)).toEqual(['0', '1', '2', '3', '4']);
    expect(rows[0].tagName).toBe('A');
    expect(rows[0].getAttribute('href')).toContain('at=vision/dimension:vision.pitch');
    fireEvent.click(rows[0], { ctrlKey: true });
    expect(at()).toBeNull();
  });

  it('reads its search and filter from the address, and writes them back', () => {
    vi.useFakeTimers();
    try {
      window.history.replaceState(null, '', '/layout?at=vision&list=vision&q=price&f=state%3Aconfirmed');
      const onQuery = vi.fn(), onInfo = vi.fn();
      const v = vision();
      const view = (q: string, info: string) => <ReportView collection={v} unmeasured={false} info={info} onInfo={onInfo} q={q} onQuery={onQuery} />;
      const { rerender } = render(view('', 'all'));
      expect([onQuery.mock.calls, onInfo.mock.calls]).toEqual([[['price']], [['confirmed']]]);
      rerender(view('team', 'all'));
      vi.advanceTimersByTime(2000);
      const p = new URLSearchParams(window.location.search);
      expect([p.get('list'), p.get('q'), p.getAll('f')]).toEqual(['vision', 'team', []]);
    } finally { vi.useRealTimers(); }
  });

  it('puts the reader back on the row a record was opened from', () => {
    window.history.replaceState(null, '', '/layout?at=vision');
    const v = vision();
    const first = report(v);
    fireEvent.click(first.querySelector('[data-key="ship.price"]') as HTMLElement);
    const state: unknown = window.history.state;
    cleanup();
    window.history.replaceState(state, '', '/layout?at=vision');
    report(v);
    expect((document.activeElement as HTMLElement).dataset.key).toBe('ship.price');
  });

  it('keeps paths and commands out of the rows, and says the ruling holds them', () => {
    const c = report({ ...base, node: 'saving', rows: [], facets: [], cards: [{ title: 'Save', key: 'systems.save', body: 'Its repo is C:\\games\\x with saves/a.json.', question: 'Where?', state: 'proposed', source: 's' }] });
    expect(c.querySelector('[data-role="l1-decision"]')?.textContent).toMatch(/Written as commands and file names/);
    expect(c.textContent).not.toContain('C:\\games');
  });

  it('never shows the question as if it were the answer', () => {
    const c = report({ ...base, node: 'saving', rows: [], facets: [], cards: [{ title: 'Save', key: 'systems.save', body: 'Slots or one run?', question: 'Slots or one run?', state: 'open', source: 's' }] });
    expect(c.querySelector('[data-role="l1-decision"]')?.textContent).toContain('Nothing is written yet.');
  });

  it('tech: a target said in words has no track, so its row gives the sentence that place; a measured one keeps the track', () => {
    const lines = (c: FloorL1) => [...report(c).querySelectorAll<HTMLElement>('[data-role="l1-indicator"]')];
    const said = lines(room('tech'));
    expect(said.length).toBeGreaterThan(0);
    for (const x of said) expect(x.dataset.said, x.textContent ?? '').toBe('');
    cleanup();
    const [measured] = lines({ ...base, node: 'tech', rows: [], facets: [], facts: [{ label: 'Frame', value: 19, target: 16, better: 'lower', unit: 'ms', source: 's' }] });
    expect(measured.dataset.said).toBeUndefined();
  });

  it('tech: misses first, words for the distance, old readings named', () => {
    const m = techModel({ ...base, node: 'tech', rows: [], facets: [],
      facts: [
        { label: 'Low', value: 90, unit: 'fps', at: '2026-12-18', target: 45, better: 'higher', source: 's' }, { label: 'Frame', value: 20, unit: 'ms', at: '2026-11-09', target: 16, better: 'lower', source: 's' },
        { label: 'Gate', value: 'fail', kind: 'quality', source: 's' },
      ],
      cards: [
        { title: 'Low', body: '90 fps against target 45 (higher is better)', state: 'meets', source: 's' },
        { title: 'Frame', body: '20 ms against target 16 (lower is better)', state: 'misses', source: 's' },
        { title: 'Load', body: 'under two seconds', state: 'meets', source: 's' },
      ] });
    expect(m.targets.map((t) => [t.label, t.verdict])).toEqual([['Frame', '25 % over the limit'], ['Low', '2.0 times the target'], ['Load', '']]);
    expect(m.targets[0].behind).toBe(39);
    expect(m.plain).toMatchObject([{ label: 'Gate', meets: false }]);
  });

  it('spend: parses the lines it knows, keeps the ones it does not, and says whose bill it is', () => {
    const c: FloorL1 = { ...base, node: 'llm-cost', rows: [], facets: [], facts: [{ label: 'studio CLI spend to date', value: 10, source: 's' }],
      lists: [{ title: 'Spend by task type', items: ['judge-content: 2 runs, 9.50 USD', 'odd line'], source: 's' }, { title: 'Spend by day', items: ['2026-12-19: 0.50 USD, 1 runs'], source: 's' }] };
    expect(spendModel(c)).toMatchObject({ usd: 10, tasks: [{ usd: 9.5, runs: 2 }], days: [{ usd: 0.5, runs: 1 }], rest: ['odd line'] });
    expect(report(c).textContent).toContain("The studio's log, not this game's whole cost.");
  });
});

describe('the mast of a room without records', () => {
  it('drops a source\u2019s bookkeeping and keeps a sentence written for people', () => {
    for (const t of ['decision dimension systems.combat only; no count', 'decision dimensions only (confirmed); no count', 'no economy count is served', 'studio-wide CLI spend across all games']) expect(plainNote(t)).toBe('');
    expect(plainNote('31% of facets written (183 of 598). More under Sources.')).toBe('31% of facets written (183 of 598).');
  });
});

describe('economy ledger', () => {
  it('a flow that takes a share of the gold held says so, never 0', () => {
    const flow = (id: string, over: object) => ({ id, name: id, type: 'sink', category: 'penalty', baseAmount: 0, perHour: 1.5, levelScaling: 0, minLevel: 1, coverage: {}, ...over });
    const c: FloorL1 = { ...base, node: 'economy', title: 'Economy', facets: [], rows: [flow('Death', { percentOfBalance: 0.05 }), flow('Repair', { baseAmount: 15 })],
      economy: ['Death', 'Repair'].map((key) => ({ key, rowId: key, name: key, kind: 'sink' as const, state: 'unknown', source: 's' })) };
    const { container } = render(<EconomyLedger collection={c} onOpen={vi.fn()} q="" onQuery={vi.fn()} />);
    const rows = [...container.querySelectorAll('[data-role="l1-dense-ledger-row"]')].map((r) => r.textContent);
    expect(rows[0]).toContain('5% of gold held');
    expect(rows[1]).toContain('15');
    expect(container.querySelector('[data-role="l1-table-head"]')?.textContent).toContain('Gold each time');
  });

  it('a decision row opens the decision, an item row opens the item', () => {
    const onOpen = vi.fn();
    const { container: c } = render(<EconomyLedger collection={room('economy')} onOpen={onOpen} q="" onQuery={vi.fn()} />);
    const rows = [...c.querySelectorAll<HTMLElement>('[data-role="l1-dense-ledger-row"]')];
    fireEvent.click(rows[0]);
    expect(at()).toMatch(/^economy\/dimension:/);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(rows[3]);
    expect(onOpen).toHaveBeenCalledWith('eco-cash');
  });
});

describe('empty room', () => {
  const props = { group: null, eyebrow: '', title: 'Cutscenes', note: '', symbol: null, room: 'cutscenes', gameId: 'rtai' };
  it('copies a request that names a real operation', () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { container: c } = render(<EmptyRoom {...props} state="no-source" />);
    fireEvent.click(c.querySelector('[data-role="copy-agent-request"]') as HTMLElement);
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/"rtai".*setProduction.*"cutscenes"/));
  });
  it('never says a room of decisions is waiting to be measured', () => {
    const { container: c } = render(<EmptyRoom {...props} room="vision" title="Vision" state="no-source" />);
    expect(c.querySelector('h2')?.textContent).toBe('No vision is written down yet');
  });
  it('asks for nothing outside the genre', () => {
    const { container: c } = render(<EmptyRoom {...props} state="not-in-genre" />);
    expect(c.querySelector('[data-role="copy-agent-request"]')).toBeNull();
  });
});
