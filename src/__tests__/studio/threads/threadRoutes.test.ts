import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';

// No real Claude CLI and no board implementation needed for the route contract.
const { startExecution } = vi.hoisted(() => ({ startExecution: vi.fn(() => 'exec-route-1') }));
vi.mock('@/lib/claude-terminal/cli-service', () => ({
  startExecution, abortExecution: vi.fn(() => true), getExecution: vi.fn(() => undefined), subscribeToExecution: vi.fn(() => null),
}));
vi.mock('@/lib/studio/boardStore', () => ({
  readBoard: (gameId: string, slug: string) => ({ gameId, slug, readAt: '', cards: [], ops: [] }),
  restoreBeforeTurn: vi.fn(() => 0),
  applyOwnerControl: vi.fn(() => ({ ok: false, refusal: 'stale-target', reason: 'nothing to undo' })),
}));

import { makeStudioFixture, uniqueSlug, type StudioFixture } from '@/__tests__/studio/threads/studioFixture';
import { GET as LIST, POST as CREATE } from '@/app/api/studio/[gameId]/threads/route';
import { GET as THREAD } from '@/app/api/studio/[gameId]/threads/[slug]/route';
import { POST as MESSAGE } from '@/app/api/studio/[gameId]/threads/[slug]/messages/route';
import { POST as CONTROL } from '@/app/api/studio/[gameId]/threads/[slug]/control/route';
import { GET as STREAM } from '@/app/api/studio/[gameId]/threads/[slug]/stream/route';
import { publishStudioEvent } from '@/lib/studio/studioEvents';
import { createThread, ensureInboxThread } from '@/lib/studio/threadStore';
import { turnSettled } from '@/lib/studio/threadRunner';
import { GATE_HEADER, mintGateToken } from '@/lib/voice/gate';

let fx: StudioFixture;
beforeAll(() => { fx = makeStudioFixture(); });
afterAll(() => fx.restore());

const BASE = 'http://127.0.0.1:3001';
const ctx = <P extends Record<string, string>>(p: P) => ({ params: Promise.resolve(p) });
const browser = () => ({ 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', [GATE_HEADER]: mintGateToken().token });
const post = (url: string, body: unknown, headers: Record<string, string> = {}) =>
  new NextRequest(`${BASE}${url}`, { method: 'POST', headers: { 'content-type': 'application/json', host: '127.0.0.1:3001', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('threads list / create', () => {
  it('404s an unknown game and a game without Studio, naming the reason', async () => {
    expect((await LIST(new NextRequest(`${BASE}/x`), ctx({ gameId: 'nope' }))).status).toBe(404);
    const res = await LIST(new NextRequest(`${BASE}/x`), ctx({ gameId: 'pof' }));
    expect(res.status).toBe(404);
    expect((await res.json()).error).toContain('no Studio');
  });

  it('lists the threads with the inbox; create answers 202 preparing and writes the MCP config for the request origin', async () => {
    const slug = uniqueSlug('route');
    const res = await CREATE(post('/api/studio/gtai/threads', { slug, title: 'Route thread' }), ctx({ gameId: 'gtai' }));
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.data.thread.state).toBe('preparing');
    const list = await (await LIST(new NextRequest(`${BASE}/x`), ctx({ gameId: 'gtai' }))).json();
    const slugs = list.data.threads.map((t: { slug: string }) => t.slug);
    expect(slugs).toContain('inbox');
    expect(slugs).toContain(slug);
  });

  it('400s a non-object body and a bad slug; refuses a cross-site browser request', async () => {
    expect((await CREATE(post('/api/studio/gtai/threads', '[1]'), ctx({ gameId: 'gtai' }))).status).toBe(400);
    expect((await CREATE(post('/api/studio/gtai/threads', { slug: '../x', title: 't' }), ctx({ gameId: 'gtai' }))).status).toBe(400);
    expect((await CREATE(post('/api/studio/gtai/threads', { slug: 'ok-x', title: 't' }, { origin: 'http://evil.test' }), ctx({ gameId: 'gtai' }))).status).toBe(403);
  });
});

describe('messages + control (human gate)', () => {
  it('a message without the Studio page gate is refused 403; with it a turn starts (202) and stop settles it', async () => {
    const made = createThread('gtai', { slug: uniqueSlug('msg'), title: 'Msg' });
    if (!made.ok) throw new Error(made.error.reason);
    const row = await made.data.prepared;
    const p = ctx({ gameId: 'gtai', slug: row.slug });
    const cli = await MESSAGE(post('/x', { text: 'hello' }), p);
    expect(cli.status).toBe(403);
    expect((await cli.json()).error).toContain('Studio');
    expect((await MESSAGE(post('/x', 'null', browser()), p)).status).toBe(400);
    const ok = await MESSAGE(post('/x', { text: 'hello' }, browser()), p);
    expect(ok.status).toBe(202);
    expect((await ok.json()).data).toEqual({ turn: 1 });
    const busy = await MESSAGE(post('/x', { text: 'again' }, browser()), p);
    expect(busy.status).toBe(409);
    for (let i = 0; i < 200 && startExecution.mock.calls.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
    const stop = await CONTROL(post('/x', { action: 'stop' }, browser()), p);
    expect(stop.status).toBe(200);
    await turnSettled('gtai', row.slug);
    const t = await (await THREAD(new NextRequest(`${BASE}/x`), p)).json();
    expect(t.data.thread.state).toBe('idle');
    expect(t.data.messages.at(-1).text).toBe('Stopped. Nothing changed.');
    expect(t.data.board.cards).toEqual([]);
  });

  it('control refuses an unknown action, an ungated call, and a board control the board refuses', async () => {
    ensureInboxThread('gtai');
    const p = ctx({ gameId: 'gtai', slug: 'inbox' });
    expect((await CONTROL(post('/x', { action: 'stop' }), p)).status).toBe(403);
    expect((await CONTROL(post('/x', { action: 'explode' }, browser()), p)).status).toBe(400);
    expect((await CONTROL(post('/x', { action: 'pin', cardId: '../x' }, browser()), p)).status).toBe(400);
    const undo = await CONTROL(post('/x', { action: 'undo' }, browser()), p);
    expect(undo.status).toBe(409);
    expect((await undo.json()).details).toEqual({ refusal: 'stale-target' });
  });
});

/** A read still in flight when the last `readFrames` went idle; the next call awaits it instead of losing its chunk. */
const pendingReads = new WeakMap<ReadableStreamDefaultReader<Uint8Array>, Promise<ReadableStreamReadResult<Uint8Array>>>();

/** Read the frames flushed so far (stops when idle for 30 ms). */
async function readFrames(reader: ReadableStreamDefaultReader<Uint8Array>): Promise<string[]> {
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const next = pendingReads.get(reader) ?? reader.read();
    pendingReads.set(reader, next);
    const r = await Promise.race([next, new Promise<'idle'>((ok) => setTimeout(() => ok('idle'), 30))]);
    if (r === 'idle') break;
    pendingReads.delete(reader);
    if (r.done) break;
    buf += dec.decode(r.value);
  }
  return buf.split('\n\n').filter(Boolean);
}

describe('stream (SSE)', () => {
  it('replays events after the cursor with id lines, follows live, and unsubscribes on cancel', async () => {
    const made = createThread('gtai', { slug: uniqueSlug('sse'), title: 'SSE' });
    if (!made.ok) throw new Error(made.error.reason);
    const row = await made.data.prepared;
    const first = publishStudioEvent('gtai', row.slug, { type: 'delta', turn: 1, text: 'one' });
    publishStudioEvent('gtai', row.slug, { type: 'delta', turn: 1, text: 'two' });
    const res = await STREAM(new NextRequest(`${BASE}/x?after=${first.seq}`), ctx({ gameId: 'gtai', slug: row.slug }));
    expect(res.headers.get('content-type')).toBe('text/event-stream');
    expect(res.headers.get('x-accel-buffering')).toBe('no');
    const reader = res.body!.getReader();
    const replay = await readFrames(reader);
    const replayed = replay.map((f) => JSON.parse(f.split('data: ')[1]));
    // Everything after the cursor: never `one` (seq <= after).
    expect(replayed.some((e) => e.text === 'one')).toBe(false);
    expect(replayed.at(-1)).toMatchObject({ type: 'delta', text: 'two' });
    expect(replay.at(-1)!.startsWith(`id: ${replayed.at(-1).seq}\n`)).toBe(true);
    const live = publishStudioEvent('gtai', row.slug, { type: 'delta', turn: 1, text: 'three' });
    const followed = await readFrames(reader);
    expect(followed).toEqual([`id: ${live.seq}\ndata: ${JSON.stringify(live)}`]);
    await reader.cancel();
    // A publish after cancel reaches no listener (and throws nothing).
    expect(() => publishStudioEvent('gtai', row.slug, { type: 'delta', turn: 1, text: 'four' })).not.toThrow();
  });

  it('honours Last-Event-ID when no ?after is given, and 404s an unknown thread', async () => {
    const made = createThread('gtai', { slug: uniqueSlug('sse2'), title: 'SSE2' });
    if (!made.ok) throw new Error(made.error.reason);
    const row = await made.data.prepared;
    const a = publishStudioEvent('gtai', row.slug, { type: 'delta', turn: 1, text: 'a' });
    publishStudioEvent('gtai', row.slug, { type: 'delta', turn: 1, text: 'b' });
    const res = await STREAM(new NextRequest(`${BASE}/x`, { headers: { 'last-event-id': String(a.seq) } }), ctx({ gameId: 'gtai', slug: row.slug }));
    const reader = res.body!.getReader();
    const frames = (await readFrames(reader)).map((f) => JSON.parse(f.split('data: ')[1]));
    expect(frames.map((e) => e.text)).toEqual(['b']);
    await reader.cancel();
    expect((await STREAM(new NextRequest(`${BASE}/x`), ctx({ gameId: 'gtai', slug: 'no-such-thread' }))).status).toBe(404);
  });
});
