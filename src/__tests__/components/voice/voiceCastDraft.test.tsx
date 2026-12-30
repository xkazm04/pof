// @vitest-environment jsdom
/** A submitted round whose voice could not be saved keeps its warning; a refused one keeps what was typed. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OpenRound } from '@/components/voice/castingRoundPanel';
import { CastUnsaved } from '@/components/voice/castUnsaved';
import { VoiceGame } from '@/components/voice/voiceApi';
import type { RoundView } from '@/lib/voice/castingDb';

const ROUND = {
  round: { id: 'r1', roundNo: 1, status: 'open', brief: 'b', sampleText: 's', createdAt: 1, ownerNote: null },
  candidates: [{ voice: { id: 'v1', name: 'n', designPrompt: 'p', previews: [] }, candidate: { label: 'gravel', verdict: 'cast', note: null, parentVoiceId: null, seed: null } }],
} as unknown as RoundView;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); localStorage.clear(); });

it('keeps the comment over a refused submit, and keeps the warning after the round closes', async () => {
  let answer: unknown = { success: false, error: 'held' };
  vi.stubGlobal('fetch', vi.fn((url: string) => Promise.resolve({ json: () => Promise.resolve(url.includes('view=cost') ? { success: true, data: { casts: {} } } : answer) })));
  const done = vi.fn();
  const page = () => render(<VoiceGame gameId="gtai"><CastUnsaved voices={[]} /><OpenRound r={ROUND} gate="T" onChanged={done} lineageName={() => null} /></VoiceGame>);
  const first = page();
  fireEvent.change(screen.getByTestId('casting-round-note'), { target: { value: 'younger' } });
  fireEvent.click(screen.getByTestId('casting-submit'));
  await screen.findByText('held');
  first.unmount();
  page();
  expect((screen.getByTestId('casting-round-note') as HTMLTextAreaElement).value).toBe('younger');
  answer = { success: true, data: { warning: 'saving it as a provider voice failed: 500' } };
  fireEvent.click(screen.getByTestId('casting-submit'));
  await waitFor(() => expect(done).toHaveBeenCalled());
  cleanup();
  render(<VoiceGame gameId="gtai"><CastUnsaved voices={[]} /></VoiceGame>);
  expect(screen.getByTestId('voice-cast-unsaved').textContent).toContain('gravel is cast');
});
