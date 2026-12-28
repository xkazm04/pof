// @vitest-environment jsdom
/** Export can not be pressed twice, and each quest keeps its own note. */
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useExport } from '@/components/voice/exportNote';
import { VoiceQueue } from '@/components/voice/voiceQueue';
import { VoiceGame } from '@/components/voice/voiceApi';
import type { QueueEntry } from '@/lib/voice/types';

const entry = (questId: string): QueueEntry => ({
  gameId: 'gtai', questId, lineId: `${questId}-l`, speaker: 'rivet', text: 't', textHash: 'h', purpose: [], questOrder: 0, lineOrder: 0, lineClass: 'story', when: [],
  beatId: null, beatTitle: null, beatSummary: null, present: true, syncedAt: 0, state: 'proven', takes: 1, pending: 0, approvedTakeId: null, waitingTakeId: null, lost: null, auditions: 0, unscreened: 0, flagged: 0,
});

function Queue() {
  const { notes, run } = useExport();
  return <VoiceQueue queue={[entry('one'), entry('two')]} quests={[]} selected={null} onSelect={() => {}} onExport={(q) => void run(q)} exportNotes={notes} />;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('disables the button while its export runs and keeps the note when another quest is exported', async () => {
  const replies: Array<() => void> = [];
  const fetchFn = vi.fn(() => new Promise((resolve) => {
    replies.push(() => resolve({ json: () => Promise.resolve({ success: false, error: 'held' }) }));
  }));
  vi.stubGlobal('fetch', fetchFn);
  render(<VoiceGame gameId="gtai"><Queue /></VoiceGame>);
  const [one, two] = screen.getAllByTestId('voice-export') as HTMLButtonElement[];
  fireEvent.click(one);
  fireEvent.click(one);
  expect(one.disabled).toBe(true);
  expect(fetchFn).toHaveBeenCalledTimes(1);
  replies[0]();
  await waitFor(() => expect(one.disabled).toBe(false));
  fireEvent.click(two);
  expect(screen.getAllByTestId('voice-export-note').map((n) => n.textContent)).toEqual(['Export failed: held', 'Exporting…']);
});
