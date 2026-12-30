import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { VoiceGame } from '@/components/voice/voiceApi';
import { VoiceTake } from '@/components/voice/voiceTake';
import type { TakeView } from '@/lib/voice/room';

const take: TakeView = {
  id: 'take-1', gameId: 'gtai', questId: 'arrival', lineId: 'greeting',
  voiceId: 'guard', providerVoiceId: 'stock-guard', textHash: 'line-hash',
  direction: '', sentText: 'Wait here until the ferry arrives.',
  settings: { model: 'eleven_v3', stability: 0.5, similarityBoost: 0.75, style: 0, speed: 1 },
  durationMs: 10000, loudnessLufs: -18, maxSilenceMs: 0, chars: 35,
  readbackText: null, readbackWer: null, verdict: 'pending', verdictNote: null,
  verdictAt: null, createdAt: 1, stale: false, reason: null,
};

/** The page keeps what was heard; here it is kept as the page does. */
function OneTake() {
  const [heard, setHeard] = useState(false);
  return (
    <VoiceTake take={take} n={1} voiceName="Guard" playing={false} gate={{ token: 'page-token', error: null }} heard={heard}
      onHeard={() => setHeard(true)} onChanged={() => {}} onNext={null} />
  );
}

it('unlocks approval only after 80 percent of the take has actually played', () => {
  const { container } = render(
    <VoiceGame gameId="gtai">
      <OneTake />
    </VoiceGame>,
  );
  const audio = container.querySelector('audio')!;
  const approve = screen.getByTestId<HTMLButtonElement>('voice-approve');
  let ranges: [number, number][] = [];
  Object.defineProperties(audio, {
    duration: { value: 10 },
    played: { get: () => ({ length: ranges.length, start: (i: number) => ranges[i][0], end: (i: number) => ranges[i][1] }) },
  });
  fireEvent.ended(audio);
  expect(approve.disabled).toBe(true);
  ranges = [[0, 1]];
  audio.currentTime = 1;
  fireEvent.timeUpdate(audio);
  expect(approve.disabled).toBe(true);

  fireEvent.seeking(audio);
  audio.currentTime = 9;
  fireEvent.timeUpdate(audio);
  fireEvent.seeked(audio);
  expect(approve.disabled).toBe(true);

  ranges = [[0, 1], [9, 10]];
  fireEvent.ended(audio);
  expect(approve.disabled).toBe(true);

  ranges = Array.from({ length: 10 }, (_, i) => [i, i + 0.75]);
  fireEvent.timeUpdate(audio);
  expect(approve.disabled).toBe(true);
  ranges = [[0, 4], [6, 10]];
  fireEvent.timeUpdate(audio);
  expect(approve.disabled).toBe(false);
});
