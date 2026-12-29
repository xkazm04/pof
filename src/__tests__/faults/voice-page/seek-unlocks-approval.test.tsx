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

it('keeps approval locked after the owner seeks past most of a take', () => {
  const { container } = render(
    <VoiceGame gameId="gtai">
      <VoiceTake take={take} voiceName="Guard" gate={{ token: 'page-token', error: null }} onChanged={() => {}} />
    </VoiceGame>,
  );
  const audio = container.querySelector('audio')!;
  const approve = screen.getByTestId<HTMLButtonElement>('voice-approve');
  const played: TimeRanges = { length: 1, start: () => 0, end: () => 1 };
  Object.defineProperties(audio, {
    duration: { value: 10 },
    played: { value: played },
  });
  audio.currentTime = 1;
  fireEvent.timeUpdate(audio);
  expect(approve.disabled).toBe(true);

  fireEvent.seeking(audio);
  audio.currentTime = 9;
  fireEvent.timeUpdate(audio);
  fireEvent.seeked(audio);
  expect(approve.disabled).toBe(true);
});
