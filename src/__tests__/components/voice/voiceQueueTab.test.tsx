/** A picked line is brought into the window; opening the page and a re-read move nothing; the phone's way back finds the row. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VoiceRoom } from '@/components/voice/voiceRoom';
import { VoiceGame } from '@/components/voice/voiceApi';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { QueueEntry } from '@/lib/voice/types';

const line = (lineId: string): QueueEntry => ({
  gameId: 'gtai', questId: 'q', lineId, speaker: 'rivet', text: `${lineId} text`, textHash: 'h', purpose: [], questOrder: 0, lineOrder: 0, lineClass: 'story', when: [],
  beatId: null, beatTitle: null, beatSummary: null, present: true, syncedAt: 0, state: 'awaiting-verdict', takes: 1, pending: 1, approvedTakeId: null, waitingTakeId: null, lost: null, auditions: 0, unscreened: 0, flagged: 0,
});
const QUEUE = ['l1', 'l2', 'l3'].map(line);
const ok = (data: unknown) => Promise.resolve({ json: () => Promise.resolve({ success: true, data }) });

/** Where the open line starts, as the browser would say. */
let lineTop = 0;
const shown: Array<{ el: Element; block: unknown }> = [];
const rect = Element.prototype.getBoundingClientRect;

beforeEach(() => {
  shown.length = 0;
  Element.prototype.scrollIntoView = function (this: Element, o?: boolean | ScrollIntoViewOptions) { shown.push({ el: this, block: (o as ScrollIntoViewOptions).block }); };
  Element.prototype.getBoundingClientRect = function (this: Element) {
    return this.querySelector(':scope > [data-testid="voice-line"], :scope > [role="status"]') && this.getAttribute('tabindex') === '-1' ? { ...rect.call(this), top: lineTop } as DOMRect : rect.call(this);
  };
  vi.stubGlobal('fetch', vi.fn((url: string) => {
    if (url.endsWith('/voice/gate')) return ok({ token: 'T', expiresAt: Date.now() + 600_000 });
    if (url.includes('/voice/lines?')) return ok({ line: QUEUE.find((q) => url.endsWith(`lineId=${q.lineId}`)), lost: null, bible: null, takes: [], history: [], voices: [] });
    return ok({ status: { proven: 0, total: 3, chars: 0, quests: [], next: [QUEUE[0]], lostLines: 0 }, queue: QUEUE, voices: [] });
  }));
});
afterEach(() => {
  cleanup(); vi.unstubAllGlobals(); sessionStorage.clear();
  Element.prototype.getBoundingClientRect = rect;
  delete (Element.prototype as Partial<Element>).scrollIntoView;
});

const rows = () => screen.getAllByTestId('voice-queue-line');
const opened = (id: string) => waitFor(() => expect(screen.getByTestId('voice-line').getAttribute('data-line')).toBe(id));
const open = async () => {
  render(<VoiceGame gameId="gtai"><VoiceRoom cast={null} /></VoiceGame>);
  await waitFor(() => expect(screen.queryByTestId('voice-line')).not.toBeNull());
  await opened('l1');
};

describe('the open line stays in sight', () => {
  it('comes to the top of the window when a row far down the queue is picked, and when Next to judge is pressed', async () => {
    lineTop = -629;
    await open();
    expect(shown).toEqual([]); // opening the page does not move it
    fireEvent.click(rows()[2]);
    await opened('l3');
    expect(shown.map((x) => [x.el.contains(screen.getByTestId('voice-line')), x.block])).toEqual([[true, 'start']]);
    fireEvent.click(screen.getByTestId('voice-next-to-judge'));
    await opened('l1');
    expect(shown).toHaveLength(2);
  });

  it('moves nothing when the line is already in sight, or when the queue is read again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      lineTop = 230;
      await open();
      fireEvent.click(rows()[1]);
      await opened('l2');
      lineTop = -629; // the owner scrolled down to the takes
      await vi.advanceTimersByTimeAsync(UI_TIMEOUTS.voiceRoomPoll + 10);
      expect(shown).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('leads back from the line to its row', async () => {
    lineTop = 230;
    await open();
    fireEvent.click(rows()[1]);
    await opened('l2');
    fireEvent.click(screen.getByTestId('voice-back-to-queue'));
    expect(shown.at(-1)).toEqual({ el: rows()[1], block: 'center' });
    expect(document.activeElement).toBe(rows()[1]);
  });
});
