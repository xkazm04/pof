/** A new draft on a decision that was answered before: the page shows the draft, and Enter confirms that draft. */
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import HallApp from '@/components/floor/hall/HallApp';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { floorFixture } from '@/lib/floor/fixtures';

beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
afterEach(() => { cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); });

it('shows the draft as the proposal, the earlier answer as the earlier answer, and sends the draft that was read', async () => {
  const posts: Record<string, unknown>[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)) as Record<string, unknown>);
    return new Response(JSON.stringify({ success: true, data: url.endsWith('/gate') ? { token: 't' } : { inboxId: 'ib-1' } }), { status: 200 });
  }));
  const hall = structuredClone(floorFixture('rtai').hall);
  const d = hall.decisions.find((x) => x.id === 'rtai:vision.feeling');
  if (!d) throw new Error('fixture draft missing');
  Object.assign(d, { answer: 'The old answer', answeredBy: 'you', proposal: 'The new draft' });
  const source: FloorSource = { ...fixtureSource, hall: async () => ({ ok: true, data: hall }) };
  const { container: c } = render(<HallApp source={source} gameId="rtai" item={{ kind: 'decision', id: d.id }} onSelect={vi.fn()} onExit={vi.fn()} onOpen={vi.fn()} />);
  await waitFor(() => expect(c.querySelector('article')?.textContent).toContain('Agent proposal'));
  await act(async () => {});
  const card = c.querySelector('article')?.textContent ?? '';
  expect(card).toMatch(/Agent proposal.*The new draft.*Recorded answer until you confirm.*The old answer/);
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await waitFor(() => expect(posts).toEqual([{ kind: 'move', dimension: 'vision.feeling', value: 'confirmed', draft: 'The new draft' }]));
});
