// @vitest-environment jsdom
/** A line whose speaker has no voice: heard and cast where the owner stands, and part of the same walk. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { VoiceRoom } from '@/components/voice/voiceRoom';
import { leftToDo, nextToCast } from '@/components/voice/voiceQueue';
import { VoiceGame } from '@/components/voice/voiceApi';
import type { TakeView } from '@/lib/voice/room';
import type { QueueEntry, VoiceRow } from '@/lib/voice/types';
import { fakePlayback, playThrough } from './audioFixture';

const entry = (lineId: string, speaker: string, state: QueueEntry['state'], over: Partial<QueueEntry> = {}): QueueEntry => ({
  gameId: 'gtai', questId: 'q', lineId, speaker, text: `${lineId} text`, textHash: 'h', purpose: [], questOrder: 0, lineOrder: 0, lineClass: 'story', when: [],
  beatId: null, beatTitle: null, beatSummary: null, present: true, syncedAt: 0, state, takes: 0, pending: 0, approvedTakeId: null, waitingTakeId: null, lost: null, auditions: 0, unscreened: 0, flagged: 0, ...over,
});
const voice = (id: string, characterId: string, status: VoiceRow['status'], preview = true): VoiceRow => ({
  id, gameId: 'gtai', characterId, name: `${characterId} ${id}`, providerVoiceId: null, source: 'designed', designPrompt: null, status, createdAt: 1, updatedAt: 1,
  previews: preview ? [{ generatedVoiceId: 'g', file: 'f', durationMs: 1000 }] : [],
});
const audition = (id: string, voiceId: string): TakeView => ({
  id, gameId: 'gtai', questId: 'q', lineId: 'n1', voiceId, providerVoiceId: 'p', textHash: 'h', direction: '', sentText: 's', settings: { model: 'eleven_v3', stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 },
  durationMs: 1000, loudnessLufs: -18, chars: 1, verdict: 'pending', verdictNote: null, verdictAt: null, createdAt: 1, maxSilenceMs: 0, readbackText: null, readbackWer: null, stale: true, reason: 'audition',
});

let queue: QueueEntry[];
let voices: VoiceRow[];
let takes: Record<string, TakeView[]>;
let casts: string[];

beforeEach(() => {
  queue = [entry('r1', 'rivet', 'no-takes'), entry('g1', 'guard', 'no-takes'), entry('n1', 'nurse', 'no-takes', { auditions: 2 }), entry('r2', 'rivet', 'proven')];
  voices = [voice('v1', 'rivet', 'cast'), voice('n-a', 'nurse', 'candidate'), voice('n-b', 'nurse', 'candidate')];
  takes = { r1: [], g1: [], n1: [audition('t2', 'n-b'), audition('t1', 'n-a')], r2: [] };
  casts = [];
  const good = (data: unknown) => Promise.resolve({ json: () => Promise.resolve({ success: true, data }) });
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith('/voice/gate')) return good({ token: 'T' });
    if (url.endsWith('/voices/cast')) {
      const { voiceId } = JSON.parse(String(init?.body)) as { voiceId: string };
      casts.push(voiceId);
      voices = voices.map((v) => (v.id === voiceId ? { ...v, status: 'cast' } : v));
      takes.n1 = takes.n1.map((t) => (t.voiceId === voiceId ? { ...t, stale: false, reason: null } : { ...t, reason: 'recast' }));
      queue = queue.map((e) => (e.lineId === 'n1' ? { ...e, state: 'awaiting-verdict', takes: 1, pending: 1, auditions: 0 } : e));
      return good({});
    }
    if (url.includes('/voice/lines?')) {
      const id = new URL(url, 'http://x').searchParams.get('lineId')!;
      const line = queue.find((e) => e.lineId === id)!;
      return good({ line, bible: null, takes: takes[id], history: [], voices: voices.filter((v) => v.characterId === line.speaker) });
    }
    return good({ status: { proven: 1, total: queue.length, chars: 0, next: [queue[0]], quests: [] }, queue: [...queue], voices: [...voices] });
  }));
  fakePlayback();
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); window.history.replaceState({}, '', '/'); });

const room = () => render(<VoiceGame gameId="gtai"><VoiceRoom cast={null} /></VoiceGame>);
const openLine = () => screen.queryByTestId('voice-line')?.getAttribute('data-line');
const card = (id: string) => screen.getAllByTestId('voice-candidate').find((c) => c.getAttribute('data-voice') === id)!;
const castButton = (id: string) => within(card(id)).getByTestId('voice-cast-btn') as HTMLButtonElement;
const takeCard = (id: string) => screen.getAllByTestId('voice-take').find((t) => t.getAttribute('data-take') === id)!;

describe('what is left, and the way to it', () => {
  it('names one line for each speaker who has a voice to hear and none cast; one with auditions first', () => {
    const q = [entry('n0', 'nurse', 'no-takes'), ...queue, entry('d1', 'doc', 'all-rejected')];
    const v = [...voices, voice('d-a', 'doc', 'candidate')];
    expect(nextToCast(q, v, null)?.lineId).toBe('n1');
    expect(nextToCast(q, v, { questId: 'q', lineId: 'n0' })?.lineId).toBe('d1'); // the nurse is the line that is open
    expect(nextToCast(q, v, { questId: 'q', lineId: 'd1' })?.lineId).toBe('n1');
    expect(nextToCast(queue, [voice('v1', 'rivet', 'cast')], null)).toBeNull(); // nobody to hear: the agent's move
  });

  it('counts each line once, by what it waits for', () => {
    expect(leftToDo([...queue, entry('r3', 'rivet', 'all-rejected'), entry('r4', 'rivet', 'awaiting-verdict'), entry('n2', 'nurse', 'no-takes')], voices))
      .toEqual({ judge: 1, voice: 3, speakers: ['guard', 'nurse'], takes: 2 });
  });

  it('opens on the line where a voice can be cast when no take waits, and says what is left', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('n1'));
    expect(screen.getByTestId('voice-left').textContent).toBe('0 lines wait for your verdict · 2 wait for a voice (guard, nurse) · 1 needs takes');
    expect(screen.getByTestId('voice-next-to-judge').textContent).toBe('Nothing else waits for you');
    fireEvent.click(screen.getAllByTestId('voice-queue-line')[0]);
    await waitFor(() => expect(openLine()).toBe('r1'));
    expect(screen.getByTestId('voice-next-to-judge').textContent).toBe('Next to cast: nurse →');
    fireEvent.click(screen.getByTestId('voice-next-to-judge'));
    await waitFor(() => expect(openLine()).toBe('n1'));
  });
});

describe('casting on the line', () => {
  it('hearing an audition unlocks its voice; cast there, the same take can be approved at once', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('n1'));
    await waitFor(() => expect(within(card('n-a')).getByText(/Cast unlocks/)).toBeTruthy());
    expect([castButton('n-a').disabled, castButton('n-b').disabled]).toEqual([true, true]);
    expect(screen.getByTestId('voice-hear-waiting').textContent).toBe('Hear the 2 auditions');
    act(() => playThrough(takeCard('t1').querySelector('audio')!));
    expect([castButton('n-a').disabled, castButton('n-b').disabled]).toEqual([false, true]);
    expect((within(takeCard('t1')).getByTestId('voice-approve') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(castButton('n-a'));
    await waitFor(() => expect(screen.queryByTestId('voice-cast-here')).toBeNull());
    expect(casts).toEqual(['n-a']);
    expect((within(takeCard('t1')).getByTestId('voice-approve') as HTMLButtonElement).disabled).toBe(false);
  });

  it('a voice without a preview is not cast unheard while its audition stands beside it', async () => {
    voices = [voice('v1', 'rivet', 'cast'), voice('n-a', 'nurse', 'candidate', false)];
    takes.n1 = [audition('t1', 'n-a')];
    room();
    await waitFor(() => expect(within(card('n-a')).getByText('Cast unlocks once you have played one of its auditions through.')).toBeTruthy());
    act(() => playThrough(takeCard('t1').querySelector('audio')!));
    await waitFor(() => expect(castButton('n-a').disabled).toBe(false));
  });

  it('a speaker with nobody to hear is sent to where voices are asked for', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('n1'));
    fireEvent.click(screen.getAllByTestId('voice-queue-line')[1]);
    await waitFor(() => expect(openLine()).toBe('g1'));
    expect(screen.getByTestId('voice-cast-here').textContent).toContain('guard has no voice yet, and there is none to hear.');
    fireEvent.click(screen.getByTestId('voice-ask-voices'));
    expect(new URLSearchParams(window.location.search).get('cast')).toBe('guard');
  });

  it('a speaker who has a voice shows no casting on the line', async () => {
    room();
    await waitFor(() => expect(openLine()).toBe('n1'));
    fireEvent.click(screen.getAllByTestId('voice-queue-line')[0]);
    await waitFor(() => expect(openLine()).toBe('r1'));
    expect(screen.queryByTestId('voice-cast-here')).toBeNull();
  });
});
