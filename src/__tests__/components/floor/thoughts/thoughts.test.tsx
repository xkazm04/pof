/** Send a thought from the Floor Plan: reachable from the shell, one press one write, words never lost. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CreateThoughtBodySchema } from '@pof-std/contracts';
import FloorApp from '@/components/floor/FloorApp';
import { ThoughtComposer, THOUGHT_LIMIT } from '@/components/floor/thoughts/ThoughtComposer';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { kindOfRoom, thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';
import { THOUGHT_UNANSWERED } from '@/lib/floor/hallWrites';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { createRef, StrictMode } from 'react';

type Reply = { thought?: { id: string }; runner?: string };
let posts: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
let answer: () => Promise<Response>;
const json = (body: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }));
const okWith = (data: Reply) => () => json({ success: true, data });

beforeEach(() => {
  posts = [];
  answer = okWith({ thought: { id: 't-0000aaaa' } });
  thoughtMemory.forget();
  window.history.replaceState(null, '', '/?g=rtai');
  // No request leaves the test: every door is this stub.
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return json({ success: true, data: { token: 'tok' } });
    if (init?.method === 'POST') {
      posts.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown>, headers: init.headers as Record<string, string> });
      return answer();
    }
    return json({ success: false, error: 'offline' }, 503);
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, '', '/'); });

const words = () => screen.getByLabelText('What should be made or changed?') as HTMLTextAreaElement;
const type = (text: string) => fireEvent.change(words(), { target: { value: text } });
const sendButton = () => screen.getByRole('button', { name: /^Send(ing)?/ }) as HTMLButtonElement;
const radio = (name: string) => screen.getByRole('radio', { name }) as HTMLInputElement;
const press = (key: string, target: EventTarget = window) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });

function shell(room?: string) {
  const handle = createRef<ThoughtsHandle>();
  const view = render(<Thoughts handle={handle} gameId="g1" title="Ember" room={room} />);
  act(() => { handle.current?.open(); });
  return { ...view, handle };
}

describe('the composer', () => {
  it('sends the body of the contract with the page token, to your own session by default', async () => {
    shell();
    type('  A turncoat knight  ');
    expect(radio('My own session').checked).toBe(true);
    await act(async () => { fireEvent.click(sendButton()); });
    expect(posts).toHaveLength(1);
    expect(posts[0].url).toBe('/api/games/g1/thoughts');
    expect(posts[0].headers[STATUS_GATE_HEADER]).toBe('tok');
    expect(posts[0].body).toEqual({ kind: 'other', text: 'A turncoat knight', worker: 'session' });
    expect(CreateThoughtBodySchema.safeParse(posts[0].body).success).toBe(true);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('takes the kind from the room only where exactly one kind is drawn there', () => {
    expect([kindOfRoom('characters'), kindOfRoom('story'), kindOfRoom('tech'), kindOfRoom('vision'), kindOfRoom(undefined)])
      .toEqual(['character', 'quest', 'device', undefined, undefined]);
    shell('story');
    expect(radio('Quest').checked).toBe(true);
    expect(words().value).toBe('');
  });

  it('says what each worker does, and what Send will do', () => {
    shell();
    expect(document.body.textContent).toContain('Send puts this in the inbox of Ember.');
    fireEvent.click(radio('Poof\u2019s hidden run'));
    expect(document.body.textContent).toContain('Send starts a hidden Claude Code run now');
  });

  it('shows the count only near the limit', () => {
    shell();
    type('short');
    expect(document.body.textContent).not.toContain(`of ${THOUGHT_LIMIT} characters`);
    type('x'.repeat(THOUGHT_LIMIT - 10));
    expect(document.body.textContent).toContain(`${THOUGHT_LIMIT - 10} of ${THOUGHT_LIMIT} characters`);
    expect(words().maxLength).toBe(THOUGHT_LIMIT);
  });

  it('keeps the words over a close and another room, per game', () => {
    const { handle, unmount } = shell('story');
    type('Half written');
    press('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => { handle.current?.open(); });
    expect(words().value).toBe('Half written');
    unmount();
    shell('characters');
    expect(words().value).toBe('Half written');
    expect(radio('Character').checked).toBe(true);
    expect(thoughtMemory.of('g2').text).toBe('');
  });

  it('keeps the words and says why when the door refuses', async () => {
    answer = () => json({ success: false, error: 'no folder is known for this game' }, 400);
    shell();
    type('A boat');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(screen.getByRole('alert').textContent).toBe('no folder is known for this game');
    expect(words().value).toBe('A boat');
    expect(sendButton().disabled).toBe(false);
  });

  it('a lost reply says it may have been recorded and keeps the words', async () => {
    answer = () => Promise.reject(new TypeError('Failed to fetch'));
    shell();
    type('A boat');
    await act(async () => { fireEvent.click(sendButton()); });
    expect(screen.getByRole('alert').textContent).toBe(THOUGHT_UNANSWERED);
    expect(words().value).toBe('A boat');
  });

  it('two presses send once, also over a close and reopen', async () => {
    let done!: (r: Response) => void;
    answer = () => new Promise((r) => { done = r; });
    const { handle } = shell();
    type('Once');
    await act(async () => { fireEvent.click(sendButton()); fireEvent.click(sendButton()); });
    press('Escape');
    act(() => { handle.current?.open(); });
    expect(sendButton().disabled).toBe(true);
    await act(async () => { fireEvent.submit(words().closest('form') as HTMLFormElement); });
    expect(posts).toHaveLength(1);
    await act(async () => { done(new Response(JSON.stringify({ success: true, data: { thought: { id: 't-1' } } }))); });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Sent.'));
  });

  it('a demo game says why it cannot take one', () => {
    render(<ThoughtComposer gameId="g1" title="Ember" demo onClose={() => {}} />);
    expect(document.body.textContent).toContain('staged demo data');
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });
});

describe('the notice', () => {
  it('is a band under the header that the page makes room for, never a layer over it', async () => {
    const { container } = render(<FloorApp gameId="rtai" title="RTAI" />);
    press('t');
    type('A boat');
    await act(async () => { fireEvent.click(sendButton()); });
    const band = container.querySelector('[data-role="thought-notice"]') as HTMLElement;
    expect(band.previousElementSibling).toBeNull();
    expect(band.parentElement?.previousElementSibling?.getAttribute('data-role')).toBe('app-header');
    const css = readFileSync('src/components/floor/thoughts/Thoughts.module.css', 'utf8');
    expect(css.match(/\.notice \{[^}]*\}/)?.[0]).not.toMatch(/position:\s*(absolute|fixed|sticky)/);
  });

  it('links to the thought in the Hall and opens it', async () => {
    shell();
    type('A boat');
    await act(async () => { fireEvent.click(sendButton()); });
    const link = screen.getByRole('link', { name: 'Open it in the Hall' });
    expect(link.getAttribute('href')).toBe('/?g=rtai&at=hall/operation:g1:thought:t-0000aaaa');
    fireEvent.click(link);
    expect(new URLSearchParams(window.location.search).get('at')).toBe('hall/operation:g1:thought:t-0000aaaa');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows why the hidden run did not start, until dismissed', async () => {
    answer = okWith({ thought: { id: 't-2' }, runner: 'the game has no folder' });
    shell();
    type('A boat');
    fireEvent.click(radio('Poof\u2019s hidden run'));
    await act(async () => { fireEvent.click(sendButton()); });
    expect(posts[0].body.worker).toBe('poof');
    expect(screen.getByRole('status').textContent).toContain('did not start: the game has no folder');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('from the shell', () => {
  const app = () => render(<FloorApp gameId="rtai" title="RTAI" />);
  const composer = () => screen.queryByRole('dialog', { name: 'Send a thought' });

  it.each(['/?g=rtai', '/?g=rtai&at=characters', '/?g=rtai&at=hall'])('T opens it on %s, and not while typing', async (url) => {
    window.history.replaceState(null, '', url);
    app();
    const field = document.body.appendChild(document.createElement('input'));
    press('t', field);
    expect(composer()).toBeNull();
    field.remove();
    press('t');
    expect(composer()).not.toBeNull();
    expect(document.activeElement).toBe(words());
    press('t', words());
    expect(screen.getAllByRole('dialog', { name: 'Send a thought' })).toHaveLength(1);
    press('Escape', words());
    expect(composer()).toBeNull();
  });

  // `next dev` runs every effect twice, which the owner's Poof does.
  it.each([false, true])('"+" alone, then "+" to the composer: the focus comes back to "+" (effects twice: %s)', (strict) => {
    render(<FloorApp gameId="rtai" title="RTAI" />, strict ? { wrapper: StrictMode } : undefined);
    const plus = screen.getByRole('button', { name: 'Add' });
    plus.focus();
    fireEvent.click(plus);
    press('Escape', document.activeElement ?? window);
    expect(screen.queryByRole('dialog', { name: 'Add' })).toBeNull();
    expect(document.activeElement).toBe(plus);
  });

  it.each([false, true])('"+" offers it beside Propose, and the focus comes back to "+" (effects twice: %s)', (strict) => {
    render(<FloorApp gameId="rtai" title="RTAI" />, strict ? { wrapper: StrictMode } : undefined);
    const add = screen.getByRole('button', { name: 'Add' });
    add.focus();
    fireEvent.click(add);
    fireEvent.click(screen.getByRole('button', { name: 'Send a thought' }));
    expect(composer()).not.toBeNull();
    press('Escape', words());
    expect(composer()).toBeNull();
    expect(document.activeElement).toBe(add);
  });
});
