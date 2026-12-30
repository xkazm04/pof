// @vitest-environment jsdom
/** The casting rules on the Voice page: no unheard cast, and beside a cast the unmarked voices go as declined. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OpenRound } from '@/components/voice/castingRoundPanel';
import { wasHeard } from '@/components/voice/castingRule';
import { VoiceGame } from '@/components/voice/voiceApi';
import type { RoundView } from '@/lib/voice/castingDb';

const voice = (id: string) => ({ voice: { id, name: id, designPrompt: 'p', previews: [{}] }, candidate: { label: id, verdict: 'pending', note: null, parentVoiceId: null, seed: null } });
const ROUND = { round: { id: 'r9', roundNo: 1, status: 'open', brief: 'b', sampleText: 's', createdAt: 1, ownerNote: null }, candidates: [voice('va'), voice('vb'), voice('vc')] } as unknown as RoundView;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

/** A recording of 10 s of which `ranges` have sounded. */
const sounded = (...ranges: [number, number][]) => ({ duration: 10, currentTime: 10, played: { length: ranges.length, start: (i: number) => ranges[i][0], end: (i: number) => ranges[i][1] } }) as unknown as HTMLMediaElement;

it('counts what really sounded, not where the recording stands', () => {
  expect(wasHeard(sounded([9, 10]))).toBe(false);
  expect(wasHeard(sounded([0, 4], [5, 10]))).toBe(true);
});

it('casts only a voice played through, says who goes as declined, and sends them so', async () => {
  const sent: { verdicts: { voiceId: string; verdict: string }[] }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (url.includes('view=cost')) return new Response(JSON.stringify({ success: true, data: { casts: {} } }));
    if (init?.body) sent.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ success: true, data: { warning: null } }));
  }));
  render(<VoiceGame gameId="gtai"><OpenRound r={ROUND} gate="T" onChanged={vi.fn()} lineageName={() => null} /></VoiceGame>);
  const cast = () => screen.getAllByRole<HTMLButtonElement>('button', { name: /^cast$/i });
  const submit = () => screen.getByTestId<HTMLButtonElement>('casting-submit');
  expect(cast().every((b) => b.disabled)).toBe(true);
  const audio = document.querySelector('[data-voice="vb"] audio')!;
  Object.defineProperty(audio, 'duration', { configurable: true, value: 10 });
  Object.defineProperty(audio, 'played', { configurable: true, value: sounded([0, 10]).played });
  fireEvent.ended(audio);
  expect(cast().map((b) => b.disabled)).toEqual([true, false, true]);
  expect(submit().disabled).toBe(true);
  fireEvent.click(cast()[1]);
  expect(screen.getByTestId('casting-declined').textContent).toBe('The 2 voices you did not mark are sent as declined.');
  fireEvent.click(submit());
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0].verdicts.map((v) => `${v.voiceId}:${v.verdict}`)).toEqual(['va:decline', 'vb:cast', 'vc:decline']);
});
