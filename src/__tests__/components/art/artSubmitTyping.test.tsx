// @vitest-environment jsdom
/** What is typed while an art round is being submitted stays, as unsent, after the round is read again. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ArtRoom } from '@/components/art/artRoom';

let stored: Record<string, { verdict: string; comment?: string }> = {};
let reads = 0;
let take = () => {};

function stub() {
  stored = {}; reads = 0;
  const reply = (data: unknown) => ({ json: () => Promise.resolve({ success: true, data }) });
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith('/gate')) return Promise.resolve(reply({ token: 'T' }));
    if (init?.method === 'POST') {
      const { verdicts } = JSON.parse(String(init.body)) as { verdicts: Array<{ id: string; verdict: string; comment?: string }> };
      return new Promise((res) => { take = () => { for (const v of verdicts) stored[v.id] = v; res(reply({})); }; });
    }
    if (url.includes('?round=')) {
      return Promise.resolve(reply({
        gameId: 'gtai', round: 'r1', readAt: `read-${++reads}`, problems: [],
        images: ['a', 'b'].map((id) => ({ id, image: id, url: `/x/${id}`, ...stored[id] })),
      }));
    }
    return Promise.resolve(reply({ gameId: 'gtai', readAt: 'x', configured: true, problems: [], rounds: [{ round: 'r1', images: 2, judged: 0, at: 'x' }] }));
  }));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

const card = (id: string) => within(screen.getAllByTestId('art-image').find((c) => c.getAttribute('data-id') === id)!);
const comment = (id: string) => card(id).getByRole('textbox') as HTMLTextAreaElement;
const type = (id: string, value: string) => fireEvent.change(comment(id), { target: { value } });

it('keeps a change to what was sent and to what was not, and drops what was sent', async () => {
  stub();
  render(<ArtRoom gameId="gtai" />);
  await screen.findByTestId('art-round');
  fireEvent.click(card('a').getByTestId('art-keep'));
  type('a', 'sent words');
  fireEvent.click(card('b').getByTestId('art-drop'));
  const submit = () => screen.getByTestId('art-submit') as HTMLButtonElement;
  await waitFor(() => expect(submit().disabled).toBe(false));
  fireEvent.click(submit());
  type('a', 'sent words and more');
  take();
  await waitFor(() => expect(reads).toBe(2));
  await waitFor(() => expect(comment('a').value).toBe('sent words and more'));
  expect(card('a').getByText('changed')).toBeTruthy();
  expect(card('b').getByText('recorded')).toBeTruthy();
  expect(Object.keys(JSON.parse(sessionStorage.getItem('pof:art-draft:gtai:r1')!))).toEqual(['a']);
});
