// @vitest-environment jsdom
/** A scene heard in play order: what each line plays, what can not be heard and why, and one press that plays them in turn. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { VoiceRoom } from '@/components/voice/voiceRoom';
import { sceneOf } from '@/components/voice/voiceScene';
import { VoiceGame } from '@/components/voice/voiceApi';
import type { QueueEntry, VoiceRow } from '@/lib/voice/types';
import { fakePlayback, playThrough } from './audioFixture';

const entry = (lineId: string, over: Partial<QueueEntry> = {}): QueueEntry => ({
  gameId: 'gtai', questId: 'q', lineId, speaker: 'rivet', text: `${lineId} text`, textHash: 'h', purpose: [], questOrder: 0, lineOrder: 0, lineClass: 'story', when: [],
  beatId: 'b2', beatTitle: 'The Payphone', beatSummary: null, present: true, syncedAt: 0, state: 'no-takes', takes: 0, pending: 0, approvedTakeId: null, waitingTakeId: null, lost: null,
  auditions: 0, unscreened: 0, flagged: 0, ...over,
});
const QUEUE = [
  entry('elsewhere', { beatId: 'b1', beatTitle: 'Before', state: 'proven', approvedTakeId: 't0' }),
  entry('s1', { state: 'proven', approvedTakeId: 't1', waitingTakeId: 't1-other' }),
  entry('bark', { lineClass: 'bark', when: ['kill'], state: 'proven', approvedTakeId: 'tb' }),
  entry('s2', { state: 'awaiting-verdict', waitingTakeId: 't2', pending: 1, takes: 1 }),
  entry('s3', { speaker: 'nurse', auditions: 1 }),
  entry('s4', { state: 'all-rejected', takes: 1 }),
  entry('s5'),
  entry('s6', { state: 'proven', approvedTakeId: 't6' }),
];
const CAST = [{ id: 'v1', characterId: 'rivet', name: 'Liam', status: 'cast', previews: [], createdAt: 0 }] as unknown as VoiceRow[];

describe('what a scene plays', () => {
  it('is its story lines in play order: the approved take, else the newest that waits, else why there is none; barks apart', () => {
    const s = sceneOf(QUEUE, CAST, { questId: 'q', lineId: 's3' })!;
    expect(s.title).toBe('The Payphone');
    expect(s.story.map((l) => [l.entry.lineId, l.takeId, l.approved, l.why])).toEqual([
      ['s1', 't1', true, null], ['s2', 't2', false, null], ['s3', null, false, 'nurse has no cast voice'],
      ['s4', null, false, 'every take was rejected'], ['s5', null, false, 'no current take'], ['s6', 't6', true, null],
    ]);
    expect(s.barks.map((l) => [l.entry.lineId, l.takeId])).toEqual([['bark', 'tb']]);
  });
  it('is nothing for a line no beat lists, and for a beat of barks only', () => {
    expect(sceneOf([entry('b', { lineClass: 'bark' })], CAST, { questId: 'q', lineId: 'b' })).toBeNull();
    expect(sceneOf([entry('x', { beatId: null })], CAST, { questId: 'q', lineId: 'x' })).toBeNull();
    expect(sceneOf(QUEUE, CAST, { questId: 'q', lineId: 'gone' })).toBeNull();
  });
});

describe('hearing it', () => {
  beforeEach(() => {
    const good = (data: unknown) => Promise.resolve({ json: () => Promise.resolve({ success: true, data }) });
    const take = { id: 't2', voiceId: 'v1', textHash: 'h', direction: '', sentText: 's', settings: { model: 'eleven_v3', stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 }, durationMs: 1, loudnessLufs: -18, chars: 1, verdict: 'pending', verdictNote: null, stale: false, reason: null, maxSilenceMs: 0, readbackText: null, readbackWer: null, createdAt: 1 };
    vi.stubGlobal('fetch', vi.fn((url: string) => {
      if (url.endsWith('/voice/gate')) return good({ token: 'T' });
      if (url.includes('/voice/lines?')) {
        const id = new URL(url, 'http://x').searchParams.get('lineId')!;
        return good({ line: QUEUE.find((e) => e.lineId === id), bible: null, takes: id === 's2' ? [take] : [], history: [], voices: CAST });
      }
      return good({ status: { proven: 0, total: QUEUE.length, chars: 0, next: [], quests: [] }, queue: QUEUE, voices: CAST });
    }));
    fakePlayback();
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); sessionStorage.clear(); });

  const row = (id: string) => screen.getAllByTestId('voice-scene-line').find((r) => r.getAttribute('data-line') === id)!;
  const sound = (id: string) => row(id).querySelector('audio')!;
  const open = async () => {
    render(<VoiceGame gameId="gtai"><VoiceRoom cast={null} /></VoiceGame>);
    await waitFor(() => expect(screen.getByTestId('voice-line').getAttribute('data-line')).toBe('s2'));
    fireEvent.click(await screen.findByTestId('voice-hear-scene'));
    expect(document.activeElement).toBe(screen.getByTestId('voice-scene-play'));
    expect(screen.queryByTestId('voice-hear-scene')).toBeNull();
  };
  const playing = () => screen.getAllByTestId('voice-scene-line').filter((r) => r.querySelector('audio') && !r.querySelector('audio')!.paused).map((r) => r.getAttribute('data-line'));

  it('one press plays the story lines that can be heard, one at a time and as the game plays them, and names the others', async () => {
    await open();
    expect(screen.getByTestId('voice-scene').textContent).toContain('3 of 6 story lines can be heard');
    expect(row('s3').textContent).toContain('nurse has no cast voice');
    expect(sound('s1').getAttribute('src')).toContain('takeId=t1&as=game');
    expect(playing()).toEqual(['s1']);
    act(() => playThrough(sound('s1')));
    expect(playing()).toEqual(['s2']);
    expect(screen.getByTestId('voice-scene-now').textContent).toBe('Playing s2 (2 of 3)');
    act(() => playThrough(sound('s2')));
    expect(playing()).toEqual(['s6']);
    act(() => playThrough(sound('s6')));
    expect(playing()).toEqual([]);
    expect(screen.getByTestId('voice-scene-now').textContent).toBe('');
  });

  it('a waiting take heard in the scene is heard: its Approve is open on the line', async () => {
    await open();
    const approve = () => screen.getByTestId('voice-approve') as HTMLButtonElement;
    await waitFor(() => expect((screen.getByTestId('voice-reject') as HTMLButtonElement).disabled).toBe(false));
    expect(approve().disabled).toBe(true);
    act(() => playThrough(sound('s1')));
    act(() => playThrough(sound('s2')));
    expect(approve().disabled).toBe(false);
  });

  it('plays from a line on, opens a line without closing the scene, plays a bark alone, and closes', async () => {
    await open();
    fireEvent.click(within(row('s2')).getByRole('button', { name: 'Play the scene from s2' }));
    expect(playing()).toEqual(['s2']);
    fireEvent.click(within(row('bark')).getByRole('button', { name: 'Play bark' }));
    expect(playing()).toEqual(['bark']);
    act(() => playThrough(sound('bark')));
    expect(playing()).toEqual([]);
    fireEvent.click(within(row('s6')).getByRole('button', { name: 'Open s6' }));
    await waitFor(() => expect(screen.getByTestId('voice-line').getAttribute('data-line')).toBe('s6'));
    expect(row('s6').getAttribute('aria-current')).toBe('true');
    expect(document.activeElement?.contains(screen.getByTestId('voice-line'))).toBe(true);
    expect(document.activeElement?.contains(screen.getByTestId('voice-scene'))).toBe(false);
    fireEvent.click(screen.getByTestId('voice-scene-close'));
    expect(screen.queryByTestId('voice-scene')).toBeNull();
    expect(document.activeElement?.contains(screen.getByTestId('voice-hear-scene'))).toBe(true);
  });
});
