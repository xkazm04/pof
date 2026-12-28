// @vitest-environment jsdom
/** A paid run is still shown as running after its form went and came back, and its result is there to read. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VoiceGenerate } from '@/components/voice/voiceGenerate';
import { VoiceCast } from '@/components/voice/voiceCast';
import { VoiceGame } from '@/components/voice/voiceApi';
import type { QueueEntry, VoiceRow } from '@/lib/voice/types';

const VOICE = { id: 'v1', characterId: 'rivet', name: 'Liam', providerVoiceId: 'p', source: 'stock', status: 'cast', previews: [], createdAt: 0, takeProfile: null } as unknown as VoiceRow;
const posts: Array<(body: unknown) => void> = [];
function stub() {
  posts.length = 0;
  vi.stubGlobal('fetch', vi.fn((_url: string, init?: RequestInit) => new Promise((res) => { if (init?.method === 'POST') posts.push((body) => res({ json: () => Promise.resolve(body) })); })));
}
afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

it.each([
  ['voice-generate-run', () => <VoiceGenerate line={{ questId: 'q', lineId: 'l1' }} text="words" voices={[VOICE]} onGenerated={done} />,
    { takes: [{}], chars: 4 }, '1 takes generated · 4 chars'],
  ['voice-design', () => <VoiceCast queue={[{ speaker: 'rivet' } as QueueEntry]} voices={[]} gate="T" onChanged={done} />,
    { voices: [{}], chars: 9 }, '1 candidates designed · 9 chars'],
] as const)('%s', async (button, form, data, said) => {
  stub();
  done.mockClear();
  const press = () => screen.getByTestId(button) as HTMLButtonElement;
  const first = render(<VoiceGame gameId="gtai">{form()}</VoiceGame>);
  fireEvent.click(press());
  fireEvent.click(press());
  first.unmount();
  render(<VoiceGame gameId="gtai">{form()}</VoiceGame>);
  expect(press().disabled).toBe(true);
  fireEvent.click(press());
  expect(posts).toHaveLength(1);
  posts[0]({ success: true, data });
  await waitFor(() => expect(press().disabled).toBe(false));
  expect(screen.getByText(said)).toBeTruthy();
  expect(done).toHaveBeenCalled();
});

const done = vi.fn();
