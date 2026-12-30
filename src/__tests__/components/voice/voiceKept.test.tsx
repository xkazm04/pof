// @vitest-environment jsdom
/** What the owner typed and where they were: kept until the server takes it, and moved only by them. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VoiceRoom } from '@/components/voice/voiceRoom';
import { VoiceGame } from '@/components/voice/voiceApi';
import { rememberUnsaved } from '@/components/voice/castUnsaved';
import { KEPT_CHARS, KEPT_ENTRIES, readKeptText, setKeptText } from '@/components/workroom/keptText';
import { DEVICE_NOT_ALLOWED } from '@/lib/devices/wire';
import type { QueueEntry } from '@/lib/voice/types';

const entry = (lineId: string, state: QueueEntry['state']): QueueEntry => ({
  gameId: 'gtai', questId: 'q', lineId, speaker: 'rivet', text: `${lineId} text`, textHash: 'h', purpose: [], questOrder: 0, lineOrder: 0, lineClass: 'story', when: [],
  beatId: null, beatTitle: null, beatSummary: null, present: true, syncedAt: 0, state, takes: 1, pending: 1, approvedTakeId: null, waitingTakeId: null, lost: null, auditions: 0, unscreened: 0, flagged: 0,
});
const take = (lineId: string) => ({
  id: `take-${lineId}`, voiceId: 'v1', textHash: 'h', direction: '', sentText: 's', settings: { model: 'eleven_v3', stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 },
  durationMs: 1, loudnessLufs: -18, chars: 1, verdict: 'pending', verdictNote: null, stale: false, reason: null, maxSilenceMs: 0, readbackText: null, readbackWer: null,
});
const voice = { id: 'v1', characterId: 'rivet', name: 'Liam', providerVoiceId: null as string | null, source: 'designed', status: 'cast', previews: [], createdAt: 0 };

let queue: QueueEntry[] = [];
let voices: Array<typeof voice> = [];
let gateRefused: string | null = null;
let verdict: (() => Promise<unknown>) | null = null;

function stub() {
  queue = [entry('a1', 'awaiting-verdict'), entry('a2', 'awaiting-verdict')];
  voices = []; gateRefused = null; verdict = null;
  const reply = (body: unknown) => Promise.resolve({ json: () => Promise.resolve(body) });
  const good = (data: unknown) => reply({ success: true, data });
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.endsWith('/voice/gate')) return gateRefused ? reply({ success: false, error: gateRefused }) : good({ token: 'T' });
    if (url.includes('/voice/lines?')) {
      const id = new URL(url, 'http://x').searchParams.get('lineId')!;
      return good({ line: entry(id, 'awaiting-verdict'), bible: null, takes: [take(id)], history: [], voices: [] });
    }
    if (url.endsWith('/verdict')) return verdict!();
    return good({ status: { proven: 0, total: queue.length, chars: 0, next: [queue[0]], quests: [] }, queue: [...queue], voices });
  }));
}
const room = () => render(<VoiceGame gameId="gtai"><VoiceRoom cast={null} /></VoiceGame>);
const openLine = () => screen.getByTestId('voice-line').getAttribute('data-line');
const noteBox = () => screen.findByTestId('voice-verdict-note') as Promise<HTMLTextAreaElement>;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const pick = (lineId: string) => fireEvent.click(screen.getAllByTestId('voice-queue-line').find((b) => b.getAttribute('data-line') === lineId)!);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); localStorage.clear(); });

describe('typed text', () => {
  it('survives another line, another tab and a reload, with the line that was open', async () => {
    stub();
    const first = room();
    type(await noteBox(), 'note one');
    type(screen.getByTestId('voice-direction'), 'whisper');
    pick('a2');
    await waitFor(() => expect(openLine()).toBe('a2'));
    expect((await noteBox()).value).toBe('');
    fireEvent.click(screen.getByRole('tab', { name: /^Cast$/ }));
    fireEvent.click(screen.getByRole('tab', { name: /^Queue$/ }));
    pick('a1');
    await waitFor(() => expect(openLine()).toBe('a1'));
    expect((await noteBox()).value).toBe('note one');
    pick('a2');
    first.unmount();
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    pick('a1');
    await waitFor(async () => expect((await noteBox()).value).toBe('note one'));
    expect((screen.getByTestId('voice-direction') as HTMLTextAreaElement).value).toBe('whisper');
  });

  it('stays after a refused write, stays when typed while a write was on its way, and goes when the server took it', async () => {
    stub();
    room();
    type(await noteBox(), 'first');
    const reject = () => screen.getByTestId('voice-reject') as HTMLButtonElement;
    await waitFor(() => expect(reject().disabled).toBe(false));
    verdict = () => Promise.resolve({ json: () => Promise.resolve({ success: false, error: 'no' }) });
    fireEvent.click(reject());
    await screen.findByText('no');
    expect((await noteBox()).value).toBe('first');
    let release = () => {};
    verdict = () => new Promise((r) => { release = () => r({ json: () => Promise.resolve({ success: true, data: {} }) }); });
    fireEvent.click(reject());
    type(await noteBox(), 'first and more');
    release();
    await waitFor(() => expect(reject().disabled).toBe(false));
    expect((await noteBox()).value).toBe('first and more');
    verdict = () => Promise.resolve({ json: () => Promise.resolve({ success: true, data: {} }) });
    fireEvent.click(reject());
    await waitFor(async () => expect((await noteBox()).value).toBe(''));
  });

  it('is bounded', () => {
    setKeptText('long', 'x'.repeat(KEPT_CHARS + 10));
    expect(readKeptText('long')).toHaveLength(KEPT_CHARS);
    for (let i = 0; i < KEPT_ENTRIES; i++) setKeptText(`k${i}`, 'v');
    expect(readKeptText('long')).toBe('');
  });
});

describe('the selected line', () => {
  it('stays when the next line to judge changes, and says when it left the queue', async () => {
    stub();
    room();
    await noteBox();
    verdict = () => { queue = [entry('a2', 'awaiting-verdict'), entry('a1', 'proven')]; return Promise.resolve({ json: () => Promise.resolve({ success: true, data: {} }) }); };
    await waitFor(() => expect((screen.getByTestId('voice-reject') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('voice-reject'));
    await waitFor(() => expect(screen.getAllByTestId('voice-queue-line')[0].getAttribute('data-line')).toBe('a2'));
    expect(openLine()).toBe('a1');
    cleanup();
    queue = [entry('a2', 'awaiting-verdict')];
    room();
    expect((await screen.findByTestId('voice-line-gone')).textContent).toContain('a1 of q is no longer in the queue');
  });
});

describe('what the room says', () => {
  it('a device that is not let in reads why, once, on every tab, and is not told it can listen', async () => {
    stub();
    gateRefused = DEVICE_NOT_ALLOWED;
    room();
    await noteBox();
    const why = () => screen.getAllByTestId('cockpit-gate-note').map((n) => n.textContent);
    expect(why()).toEqual([`You can not answer here yet. ${DEVICE_NOT_ALLOWED}`]);
    expect(document.body.textContent!.split(DEVICE_NOT_ALLOWED)).toHaveLength(2);
    fireEvent.click(screen.getByRole('tab', { name: /^Cast$/ }));
    expect(why()).toHaveLength(1);
  });

  it('a cast not saved at the provider says so until it is saved or dismissed', async () => {
    stub();
    voices = [voice];
    rememberUnsaved('/api/games/gtai/voice', 'v1', 'R1 gravel', 'saving it failed: 500');
    const first = room();
    expect((await screen.findByTestId('voice-cast-unsaved')).textContent).toContain('tried again when the first take is generated');
    first.unmount();
    voices = [{ ...voice, providerVoiceId: 'p1' }];
    room();
    await waitFor(() => expect(screen.queryByTestId('voice-cast-unsaved')).toBeNull());
    cleanup();
    voices = [voice];
    room();
    fireEvent.click(await screen.findByTestId('voice-cast-unsaved-dismiss'));
    expect(screen.queryByTestId('voice-cast-unsaved')).toBeNull();
  });
});
