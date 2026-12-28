// @vitest-environment jsdom
/** Judging a quest's waiting takes: where the page opens, hearing them in one press, what counts as heard, and the step to the next line. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { VoiceRoom } from '@/components/voice/voiceRoom';
import { VoiceGame } from '@/components/voice/voiceApi';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { QueueEntry, TakeVerdict } from '@/lib/voice/types';
import { fakePlayback, playThrough, played } from './audioFixture';

const entry = (lineId: string, state: QueueEntry['state'], pending: number): QueueEntry => ({
  gameId: 'gtai', questId: 'q', lineId, speaker: 'rivet', text: `${lineId} text`, textHash: 'h', purpose: [], questOrder: 0, lineOrder: 0, lineClass: 'story', when: [],
  beatId: null, beatTitle: null, beatSummary: null, present: true, syncedAt: 0, state, takes: pending, pending, approvedTakeId: null, waitingTakeId: null, lost: null, auditions: 0, unscreened: 0, flagged: 0,
});
const take = (lineId: string, n: number, verdict: TakeVerdict = 'pending') => ({
  id: `${lineId}-t${n}`, voiceId: 'v1', textHash: 'h', direction: 'dry', sentText: 's', settings: { model: 'eleven_v3', stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 },
  durationMs: 1000, loudnessLufs: -18, chars: 1, verdict, verdictNote: null, stale: false, reason: null, maxSilenceMs: 0, readbackText: null, readbackWer: null, createdAt: n,
});
const VOICES = [{ id: 'v1', characterId: 'rivet', name: 'Liam', providerVoiceId: 'p1', source: 'designed', status: 'cast', previews: [], createdAt: 0 }];
let queue: QueueEntry[];
let takes: Record<string, ReturnType<typeof take>[]>;
let sent: Array<{ takeId: string; verdict: string }>;
/** Set: a verdict is answered only when the returned function is called. */
let held: Promise<void> | null;
const hold = () => { let go = () => {}; held = new Promise<void>((r) => { go = r; }); return () => go(); };

beforeEach(() => {
  queue = [entry('a1', 'no-takes', 0), entry('a2', 'awaiting-verdict', 3), entry('a3', 'awaiting-verdict', 1)];
  takes = { a1: [], a2: [take('a2', 3), take('a2', 2), take('a2', 1)], a3: [take('a3', 1)] };
  sent = [];
  held = null;
  const good = (data: unknown) => Promise.resolve({ json: () => Promise.resolve({ success: true, data }) });
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith('/voice/gate')) return good({ token: 'T' });
    if (url.includes('/voice/lines?')) {
      const id = new URL(url, 'http://x').searchParams.get('lineId')!;
      return good({ line: queue.find((e) => e.lineId === id), bible: null, takes: takes[id], history: [], voices: VOICES });
    }
    if (url.endsWith('/verdict')) {
      const b = JSON.parse(String(init?.body)) as { takeId: string; verdict: 'approved' | 'rejected' };
      sent.push(b);
      const line = b.takeId.split('-')[0];
      takes[line] = takes[line].map((t) => (t.id === b.takeId ? { ...t, verdict: b.verdict } : t));
      if (b.verdict === 'approved') queue = queue.map((e) => (e.lineId === line ? { ...e, state: 'proven' } : e));
      return held ? held.then(() => good({ take: null })) : good({ take: null });
    }
    return good({ status: { proven: 0, total: queue.length, chars: 0, next: [queue[0]], quests: [] }, queue: [...queue], voices: VOICES });
  }));
  fakePlayback();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

const room = () => render(<VoiceGame gameId="gtai"><VoiceRoom cast={null} /></VoiceGame>);
const openLine = () => screen.queryByTestId('voice-line')?.getAttribute('data-line');
const card = (id: string) => screen.getAllByTestId('voice-take').find((t) => t.getAttribute('data-take') === id)!;
const audioOf = (id: string) => card(id).querySelector('audio')!;
const button = (id: string, testId: string) => within(card(id)).getByTestId(testId) as HTMLButtonElement;
const ready = () => waitFor(() => expect((screen.getAllByTestId('voice-reject')[0] as HTMLButtonElement).disabled).toBe(false));

describe('judging the waiting takes', () => {
  it('opens on the first line that waits for a verdict, not on one with nothing to hear', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
  });

  it('puts the takes before the paid form while takes wait', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    expect(screen.getAllByTestId('voice-take')[0].compareDocumentPosition(screen.getByTestId('voice-generate')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a seek is not a hearing: Approve waits for the part that was really played', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    const a = audioOf('a2-t3');
    played(a, [[8.5, 9]], 10);
    fireEvent.timeUpdate(a);
    fireEvent.ended(a);
    expect(button('a2-t3', 'voice-approve').disabled).toBe(true);
    played(a, [[0, 5], [6, 9.5]], 10);
    fireEvent.timeUpdate(a);
    expect(button('a2-t3', 'voice-approve').disabled).toBe(false);
  });

  it('only the sound the game plays counts: the provider original does not unlock Approve', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    fireEvent.click(button('a2-t3', 'voice-take-listen-mode'));
    playThrough(audioOf('a2-t3'));
    expect(button('a2-t3', 'voice-approve').disabled).toBe(true);
    fireEvent.click(button('a2-t3', 'voice-take-listen-mode'));
    playThrough(audioOf('a2-t3'));
    expect(button('a2-t3', 'voice-approve').disabled).toBe(false);
  });

  it('one press plays every waiting take in turn; each unlocks by its own playing', async () => {
    takes.a2 = [take('a2', 3), take('a2', 2, 'rejected'), take('a2', 1)];
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    const run = screen.getByTestId('voice-hear-waiting');
    expect(run.textContent).toBe('Hear the 2 waiting takes');
    fireEvent.click(run);
    expect(audioOf('a2-t3').paused).toBe(false);
    expect(screen.getByTestId('voice-hearing').textContent).toBe('Playing take 3 (1 of 2)');
    act(() => playThrough(audioOf('a2-t3')));
    expect(audioOf('a2-t1').paused).toBe(false);
    expect(audioOf('a2-t2').paused).toBe(true);
    expect(button('a2-t3', 'voice-approve').disabled).toBe(false);
    expect(button('a2-t1', 'voice-approve').disabled).toBe(true);
    act(() => playThrough(audioOf('a2-t1')));
    expect(screen.getByTestId('voice-hearing').textContent).toBe('');
    expect(run.textContent).toBe('Hear the 2 waiting takes');
  });

  it('the run stops at the press of Stop, at a pause, and says which take did not play', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    const run = screen.getByTestId('voice-hear-waiting');
    fireEvent.click(run);
    fireEvent.click(run);
    expect(audioOf('a2-t3').paused).toBe(true);
    expect(run.textContent).toBe('Hear the 3 waiting takes');
    fireEvent.click(run);
    act(() => audioOf('a2-t3').pause());
    expect(run.textContent).toBe('Hear the 3 waiting takes');
    fireEvent.click(run);
    fireEvent.error(audioOf('a2-t3'));
    expect(screen.getByTestId('voice-hearing').textContent).toBe('Stopped: take 3 could not be played as the game plays it.');
  });

  it('Approve and next approves the heard take, opens the next waiting line and says what was proven; Approve alone stays', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    expect(button('a2-t2', 'voice-approve-next').disabled).toBe(true);
    playThrough(audioOf('a2-t2'));
    fireEvent.click(button('a2-t2', 'voice-approve-next'));
    await waitFor(() => expect(openLine()).toBe('a3'));
    expect(sent).toEqual([{ takeId: 'a2-t2', verdict: 'approved', note: '' }]);
    expect(screen.getByTestId('voice-just-judged').textContent).toBe('a2 is proven.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('voice-hear-waiting')));
    // The last line that waits: there is no next one to go to.
    await waitFor(() => expect(within(card('a3-t1')).queryByTestId('voice-approve-next')).toBeNull());
    playThrough(audioOf('a3-t1'));
    fireEvent.click(button('a3-t1', 'voice-approve'));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(openLine()).toBe('a3');
  });

  it('an answer that comes after the owner went to another line does not move them', async () => {
    queue.push(entry('a4', 'awaiting-verdict', 1));
    takes.a4 = [take('a4', 1)];
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    playThrough(audioOf('a2-t2'));
    const answer = hold();
    fireEvent.click(button('a2-t2', 'voice-approve-next'));
    await waitFor(() => expect(sent).toHaveLength(1));
    fireEvent.click(screen.getAllByTestId('voice-queue-line')[3]);
    await waitFor(() => expect(openLine()).toBe('a4'));
    await act(async () => { answer(); await new Promise((r) => setTimeout(r, 30)); });
    expect(openLine()).toBe('a4');
  });

  it('takes that arrive while the owner writes leave the keyboard in the field', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      // The line the owner goes to has no takes yet; they come while the direction is being written.
      room();
      await waitFor(() => expect(openLine()).toBe('a2'));
      takes.a3 = [];
      fireEvent.click(screen.getByTestId('voice-next-to-judge'));
      await waitFor(() => expect(openLine()).toBe('a3'));
      expect(screen.queryByTestId('voice-hear-waiting')).toBeNull();
      const field = screen.getByTestId('voice-generate').querySelector('textarea, input') as HTMLElement;
      field.focus();
      takes.a3 = [take('a3', 1)];
      act(() => { vi.advanceTimersByTime(UI_TIMEOUTS.voiceRoomPoll); });
      await waitFor(() => expect(screen.queryByTestId('voice-hear-waiting')).not.toBeNull());
      expect(document.activeElement).toBe(field);
    } finally { vi.useRealTimers(); }
  });

  it('a take that was heard stays heard when the owner looks at another line and comes back', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    playThrough(audioOf('a2-t1'));
    fireEvent.click(screen.getAllByTestId('voice-queue-line')[2]);
    await waitFor(() => expect(openLine()).toBe('a3'));
    fireEvent.click(screen.getAllByTestId('voice-queue-line')[1]);
    await waitFor(() => expect(openLine()).toBe('a2'));
    await ready();
    expect(button('a2-t1', 'voice-approve').disabled).toBe(false);
    expect(button('a2-t3', 'voice-approve').disabled).toBe(true);
  });
});
