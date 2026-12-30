import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import FloorApp from '@/components/floor/FloorApp';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { RulesLayer } from '@/components/floor/rules/RulesLayer';
import { RecordRules } from '@/components/floor/rules/RecordRules';
import { decodeAt } from '@/lib/floor/url';

const broken = { id: 'named', title: 'Every item has a summary', why: 'Players need a description.', by: 'Designer', collection: 'items' };
const result = { rule: 'named', state: 'broken', checked: 1, broken: [{ id: 'coin', name: 'Coin', what: 'The record needs a value for summary' }], unknown: [] };
const answer = (data: unknown) => Promise.resolve(new Response(JSON.stringify({ success: true, data })));
const base = { source: fixtureSource, gameId: 'rtai', onBack: vi.fn(), onOpen: vi.fn() };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); window.history.replaceState(null, '', '/'); });

it('lists broken rules first and opens a rule and its record', async () => {
  const source = {
    ...fixtureSource,
    directory: async () => ({ ok: true as const, data: {
      rooms: { 'items-records': 'Items' },
      index: { 'items-records': { coin: [{ kind: 'pipeline' as const, key: 'items.coin' }] } },
      rows: { 'items-records': [['coin', 'Coin'] as [string, string]] },
    } }),
  };
  vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => url.includes('?rule=')
    ? answer({ rules: [broken], results: [result] })
    : answer({ rules: [{ ...broken, id: 'fine', title: 'Names are unique' }, broken], results: [{ ...result, rule: 'fine', state: 'holds', broken: [] }, result] })));
  const { rerender } = render(<RulesLayer {...base} source={source} />);
  expect(screen.getByText('Reading design rules…')).toBeTruthy();
  const open = await screen.findByRole('button', { name: broken.title });
  expect(screen.getAllByRole('listitem')[0].contains(open)).toBe(true);
  fireEvent.click(open);
  expect(base.onOpen).toHaveBeenLastCalledWith('design-rules', 'rule', 'named');
  expect(decodeAt('design-rules/rule:named')).toEqual({ ok: true, data: { layer: 'item', room: 'design-rules', kind: 'rule', key: 'named' } });
  rerender(<RulesLayer {...base} source={source} ruleId="named" />);
  expect(await screen.findByText(broken.why)).toBeTruthy();
  expect(screen.getByText('Written by Designer')).toBeTruthy();
  fireEvent.click(await screen.findByRole('button', { name: 'Coin' }));
  expect(base.onOpen).toHaveBeenLastCalledWith('items-records', 'pipeline', 'items.coin');
});

it('tells a failed read from an empty room, and opens a rule from a record', async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ success: false, error: 'Offline' }), { status: 503 }))
    .mockImplementationOnce(() => answer({ rules: [], results: [] }))
    .mockImplementation(() => answer({ rules: [broken], results: [result] }));
  vi.stubGlobal('fetch', fetch);
  const { unmount } = render(<RulesLayer {...base} />);
  expect(await screen.findByText(/Design rules could not be read/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('No design rules have been written yet.')).toBeTruthy();
  unmount();
  render(<RecordRules {...base} collection="items" id="coin" />);
  fireEvent.click(await screen.findByRole('button', { name: broken.title }));
  expect(base.onOpen).toHaveBeenLastCalledWith('design-rules', 'rule', 'named');
  expect(fetch.mock.calls.some(([url]) => url.endsWith('?collection=items&record=coin'))).toBe(true);
});

it('shows a departed rule and its reason on the list and the rule page', async () => {
  const departure = { reason: 'Item names are deliberately enough in this part.', by: 'Designer' };
  const inherited = { ...broken, id: 'series~named', series: 'shore', departure };
  vi.stubGlobal('fetch', vi.fn(() => answer({
    rules: [inherited],
    results: [{ rule: inherited.id, state: 'departed', checked: 0, broken: [], unknown: [], departure }],
  })));
  const { rerender } = render(<RulesLayer {...base} />);
  expect(await screen.findByText(departure.reason)).toBeTruthy();
  rerender(<RulesLayer {...base} ruleId={inherited.id} />);
  expect(await screen.findByText(`Departure recorded by Designer. ${departure.reason}`)).toBeTruthy();
  expect(screen.getByText('Departed')).toBeTruthy();
  expect(screen.queryByText('What breaks it')).toBeNull();
});

it('opens a rule from a Floor Plan address through the shell', async () => {
  window.history.replaceState(null, '', '/?g=rtai&sample=1&at=design-rules/rule:named');
  vi.stubGlobal('fetch', vi.fn((url: string) => String(url).includes('/rules?rule=named')
    ? answer({ rules: [broken], results: [result] })
    : Promise.resolve(new Response(JSON.stringify({ success: false, error: 'Offline' }), { status: 503 }))));
  render(<FloorApp gameId="rtai" title="RTAI" />);
  expect(await screen.findByRole('heading', { name: broken.title })).toBeTruthy();
  expect(screen.queryByTestId('floor-l2')).toBeNull();
});

it('restores aggregate record doors after the Floor Plan directory read fails', async () => {
  window.history.replaceState(null, '', '/?g=rtai&sample=1&at=design-rules/rule:named');
  const index = { 'items-records': { coin: [{ kind: 'pipeline' as const, key: 'items.coin' }] } };
  const directory = vi.spyOn(fixtureSource, 'l2Index')
    .mockResolvedValueOnce({ ok: false, error: 'Directory offline' })
    .mockResolvedValue({ ok: true, data: index });
  try {
    vi.stubGlobal('fetch', vi.fn(() => answer({
      rules: [broken], results: [{ ...result, broken: [{
        group: 'treasure', what: 'The record count is 1 and the rule allows at least 2',
        records: [{ id: 'coin', name: 'Coin' }],
      }] }],
    })));
    render(<FloorApp gameId="rtai" title="RTAI" />);
    expect(await screen.findByText(/Record links could not be read.*Directory offline/)).toBeTruthy();
    expect(screen.getByText('The record count is 1 and the rule allows at least 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry record links' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Coin' }));
    expect(new URLSearchParams(window.location.search).get('at')).toBe('items-records/pipeline:items.coin');
  } finally {
    directory.mockRestore();
  }
});
