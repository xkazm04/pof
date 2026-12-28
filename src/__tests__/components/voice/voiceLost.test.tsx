/** The Voice page says "approval lost" with the reason, never "no takes", and leads to the line. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VoiceRoom } from '@/components/voice/voiceRoom';
import { VoiceGame } from '@/components/voice/voiceApi';
import type { QueueEntry } from '@/lib/voice/types';

const line = (lineId: string, over: Partial<QueueEntry> = {}): QueueEntry => ({
  gameId: 'gtai', questId: 'q', lineId, speaker: 'rivet', text: `${lineId} text`, textHash: 'h', purpose: [], questOrder: 0, lineOrder: 0, lineClass: 'story', when: [],
  beatId: null, beatTitle: null, beatSummary: null, present: true, syncedAt: 0, state: 'no-takes', takes: 0, pending: 0, approvedTakeId: null, waitingTakeId: null, lost: null, auditions: 0, unscreened: 0, flagged: 0, ...over,
});
const QUEUE = [line('never'), line('edited', { lost: 'text-edited' }), line('uncast', { auditions: 2 }), line('again', { state: 'awaiting-verdict', takes: 1, pending: 1, lost: 'recast' })];
const ok = (data: unknown) => Promise.resolve({ json: () => Promise.resolve({ success: true, data }) });

function open(queue: QueueEntry[] = QUEUE) {
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.endsWith('/voice/gate')) return ok({ token: 'T', expiresAt: Date.now() + 600_000 });
    if (url.includes('/voice/lines?')) {
      const at = queue.find((q) => url.endsWith(`lineId=${q.lineId}`))!;
      return ok({ line: at, bible: null, takes: [], history: [], voices: [], lost: at.lost && { reason: at.lost, takeId: 't', approvedAt: Date.UTC(2026, 11, 5, 12), said: 'the old words' } });
    }
    return ok({ status: { proven: 0, total: queue.length, chars: 0, quests: [], next: [queue[0]], lostLines: queue.filter((q) => q.lost).length }, queue, voices: [] });
  }));
  render(<VoiceGame gameId="gtai"><VoiceRoom cast={null} /></VoiceGame>);
}
const row = (id: string) => screen.getAllByTestId('voice-queue-line').find((r) => r.getAttribute('data-line') === id)!.textContent;

afterEach(() => { cleanup(); vi.unstubAllGlobals(); sessionStorage.clear(); });

describe('a line whose approval no longer counts', () => {
  it('says so in the queue with the reason; "no takes" is left to the line that has none', async () => {
    open();
    await waitFor(() => expect(screen.getAllByTestId('voice-queue-line')).toHaveLength(4));
    expect(row('never')).toContain('no takes');
    expect(row('edited')).toContain('approval lostthe text changed');
    expect(row('edited')).not.toContain('no takes');
    expect(row('uncast')).toContain('2 auditions');
    expect(row('uncast')).not.toContain('no takes');
    expect(row('again')).toContain('awaiting verdict');
    expect(row('again')).toContain('another voice was cast');
    expect(screen.getByTestId('voice-status').textContent).toContain('2 lost their approval');
  });

  it('is one click away, and the open line says when it was approved and what the old take says', async () => {
    open();
    await waitFor(() => expect(screen.queryByTestId('voice-next-lost')).not.toBeNull());
    fireEvent.click(screen.getByTestId('voice-next-lost'));
    await waitFor(() => expect(screen.queryByTestId('voice-lost-note')).not.toBeNull());
    expect(screen.getByTestId('voice-line').getAttribute('data-line')).toBe('edited');
    expect(screen.getByTestId('voice-lost-note').textContent).toMatch(/approved a take of this line on 5 Dec 2026\. It no longer counts: the text changed\..*the old words/);
    // The other one waits for a verdict, so "Next to judge" leads there; nothing else is lost.
    expect(screen.queryByTestId('voice-next-lost')).toBeNull();
  });

  it('asks for no attention when nothing was lost', async () => {
    open([line('never')]);
    await waitFor(() => expect(screen.getAllByTestId('voice-queue-line')).toHaveLength(1));
    expect(screen.queryByTestId('voice-next-lost')).toBeNull();
    expect(screen.getByTestId('voice-status').textContent).not.toContain('lost');
  });
});
