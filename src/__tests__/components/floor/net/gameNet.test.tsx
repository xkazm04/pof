import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NetConnections } from '@/components/floor/net/GameNet';
import { StaleRoom } from '@/components/floor/net/StaleRoom';

const pass = (data: unknown) => Promise.resolve(new Response(JSON.stringify({ success: true, data })));
const fail = () => Promise.resolve(new Response(JSON.stringify({ success: false, error: 'Offline' }), { status: 500 }));
const node = 'record:tools/lantern';
const href = '/?g=sample&at=tools/pipeline:tools.lantern';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('shows direct doors, separates name hints and reads the brief only when opened', async () => {
  window.history.replaceState(null, '', '/?g=sample');
  const fetch = vi.fn((url: string) => url.includes('/brief') ? pass({ text: 'Read this before editing.', tokens: 7 }) : pass({
    standsOn: [{ from: node, to: 'record:tools/tongs', how: 'links', why: 'Uses these', node: { name: 'Tongs' }, href: '/?g=sample&at=tools/pipeline:tools.tongs' }],
    standsOnIt: [{ from: 'quest:shore', to: node, how: 'speaks-of', why: 'Names it', node: { name: 'On the shore' }, href: '/?g=sample&at=story-map/quest:shore' }],
    lost: [],
  }));
  vi.stubGlobal('fetch', fetch);
  render(<NetConnections gameId="sample" id={node} brief />);
  expect(screen.getByText('Reading connections…')).toBeTruthy();
  expect((await screen.findByRole('link', { name: 'Tongs' })).getAttribute('href')).toContain('tools.tongs');
  expect(screen.getByText('Name hints (1)')).toBeTruthy();
  expect(fetch).toHaveBeenCalledTimes(1);
  const details = screen.getByText('What an agent is told').closest('details')!;
  details.open = true;
  fireEvent(details, new Event('toggle'));
  expect(await screen.findByText('Read this before editing.')).toBeTruthy();
  expect(screen.getByText('7 estimated tokens')).toBeTruthy();
});

it('pages the stale list, opens both sides and records a gated owner review', async () => {
  let rows = Array.from({ length: 60 }, (_, i) => ({
    node: i ? 'record:tools/lantern-' + i : node, name: i ? 'Lantern ' + i : 'Lantern', href,
    because: [{ node: 'record:tools/tongs', name: 'Tongs', href: '/?g=sample&at=tools/pipeline:tools.tongs',
      at: '2026-01-02T00:00:00.000Z', why: 'Uses these' }],
  }));
  const mock = vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return pass({ token: 'browser-token' });
    if (url.endsWith('/status/write')) {
      const { nodes } = JSON.parse(String(init?.body)) as { nodes: string[] };
      rows = rows.filter((row) => !nodes.includes(row.node));
      return pass({ nodes });
    }
    const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
    return pass({ more: Math.max(0, rows.length - offset - 50), notKnown: 2, stale: rows.slice(offset, offset + 50) });
  });
  vi.stubGlobal('fetch', mock);
  render(<StaleRoom gameId="sample" onBack={vi.fn()} />);
  expect(screen.getByText('Reading what may be out of date…')).toBeTruthy();
  expect(await screen.findByRole('link', { name: 'Lantern' })).toBeTruthy();
  expect(screen.getAllByRole('link', { name: 'Tongs' })).toHaveLength(50);
  fireEvent.click(screen.getByRole('button', { name: 'Still true: Lantern' }));
  expect(await screen.findByText('Lantern marked still true.')).toBeTruthy();
  expect(mock).toHaveBeenCalledWith('/api/games/sample/status/write', expect.objectContaining({
    body: JSON.stringify({ op: 'looked', nodes: [node], by: 'owner' }),
    headers: expect.objectContaining({ 'x-poof-gate': 'browser-token' }),
  }));
  expect(await screen.findByRole('link', { name: 'Lantern 50' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Lantern' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('link', { name: 'Lantern 51' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Still true: Lantern 51' }));
  expect(await screen.findByRole('link', { name: 'Lantern 52' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
  expect(await screen.findByRole('link', { name: 'Lantern 50' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByRole('link', { name: 'Lantern 52' })).toBeTruthy();
});

it('distinguishes a failed stale read from an empty one', async () => {
  vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(fail).mockImplementation(() => pass({ stale: [], more: 0, notKnown: 0 })));
  render(<StaleRoom gameId="sample" onBack={vi.fn()} />);
  expect(await screen.findByText('Could not read the list. Offline')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Nothing is currently flagged.')).toBeTruthy();
});


it('shows the empty state after reviewing the last entry', async () => {
  let reviewed = false;
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.endsWith('/status/gate')) return pass({ token: 'browser-token' });
    if (url.endsWith('/status/write')) { reviewed = true; return pass({ nodes: [node] }); }
    return pass({ stale: reviewed ? [] : [{ node, name: 'Lantern', because: [] }], more: 0, notKnown: 0 });
  }));
  render(<StaleRoom gameId="sample" onBack={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Still true: Lantern' }));
  expect(await screen.findByText('Nothing is currently flagged.')).toBeTruthy();
});
