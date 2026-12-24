// @vitest-environment jsdom
/** A new round for a character who already has a voice waits for the owner, and the roster still names that voice. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { statusWord } from '@/components/voice/castingParts';
import { VoiceCasting } from '@/components/voice/voiceCasting';
import { VoiceGame } from '@/components/voice/voiceApi';

const CHAR = { id: 'dent', title: 'Dent', hasArt: false, cast: true, castName: 'R1·2 gravel', role: 'ghost', group: 'Souls', rounds: 2, open: true };
const round = { id: 'r2', gameId: 'gtai', characterId: 'dent', roundNo: 2, brief: 'b', sampleText: 'Hello.', model: 'm', status: 'open', ownerNote: null, createdAt: 2, closedAt: null };
const VIEW = { characterId: 'dent', title: 'Dent', role: 'ghost', art: [], bibleExcerpt: null, cast: { id: 'v1', name: 'R1·2 gravel' }, rounds: [{ round, candidates: [] }], changes: [], voiceNames: {}, characters: [CHAR] };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('the status word says the verdicts first, then who is cast', () => {
  expect(statusWord(CHAR)).toEqual({ word: 'your verdicts · cast: R1·2 gravel', tone: 'warn' });
  expect(statusWord({ ...CHAR, open: false })).toEqual({ word: 'cast', tone: 'ok' });
  expect(statusWord({ cast: false, open: true, rounds: 1 })).toEqual({ word: 'your verdicts', tone: 'warn' });
});

it('the Casting page says both in the roster and above the open round', async () => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify({ success: true, data: url.includes('?character=') ? { ...VIEW, demand: { speakers: [], needsVoice: [], castWithoutLines: [] } } : { characters: [CHAR], demand: { speakers: [], needsVoice: [], castWithoutLines: [] } } }))));
  render(<VoiceGame gameId="gtai"><VoiceCasting character="dent" gate="T" /></VoiceGame>);
  expect((await screen.findByTestId('casting-pick')).textContent).toContain('your verdicts · cast: R1·2 gravel');
  expect(screen.getByTestId('casting-open-cast').textContent).toBe('Round 2 waits for your verdicts. R1·2 gravel stays cast until you cast another voice.');
});

it('with no round open the owner can ask; a standing request is shown with their words and can be taken back', async () => {
  const posted: unknown[] = [];
  const view = { ...VIEW, rounds: [], request: { direction: 'gravel', askedAt: Date.UTC(2026, 11, 24, 10) }, characters: [{ ...CHAR, open: false, asked: true }] };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'POST') posted.push([url, JSON.parse(String(init.body))]);
    return new Response(JSON.stringify({ success: true, data: url.includes('?character=') ? view : { characters: view.characters, demand: { speakers: [], needsVoice: [], castWithoutLines: [] } } }));
  }));
  render(<VoiceGame gameId="gtai"><VoiceCasting character="dent" gate="T" /></VoiceGame>);
  expect((await screen.findByTestId('casting-asked')).textContent).toContain('Your words: “gravel”');
  expect(screen.getByTestId('casting-pick').textContent).toContain('voices asked for · cast: R1·2 gravel');
  expect((screen.getByRole('button', { name: 'Change the direction' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Take back' }));
  await waitFor(() => expect(posted).toEqual([['/api/games/gtai/voice/casting/request', { characterId: 'dent', takeBack: true }]]));
});
