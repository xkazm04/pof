'use client';

/**
 * The Queue tab: the lines in play order beside the open one (`children`). The row of the open line is kept in the
 * queue's own sight, and the jumps to the next line stay over a long list of takes.
 */
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { RoomState } from '@/lib/voice/room';
import type { QueueEntry } from '@/lib/voice/types';
import type { useExport } from './exportNote';
import { VoiceQueue, leftToDo, nextLine } from './voiceQueue';
import type { LineKey } from './voiceRoomData';
import s from './voiceQueueTab.module.css';

const ROOM = 8;

/** Scrolls `box` alone: `scrollIntoView` would move the page as well. */
function showIn(box: HTMLElement, row: Element): void {
  const b = box.getBoundingClientRect(), r = row.getBoundingClientRect();
  if (r.top < b.top) box.scrollTop -= b.top - r.top + ROOM;
  else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom + ROOM;
}

const openRow = (box: HTMLElement | null) => box?.querySelector<HTMLElement>('[aria-current="true"]') ?? null;

/**
 * `next`: where the owner can settle something by ear now, a line to judge or a speaker to cast. `said`: what the last
 * press did. `exporting` is kept by the room: a running export and its note outlive this tab.
 */
export function VoiceQueueTab({ data, sel, next, said, onOpen, exporting, children }: {
  data: RoomState; sel: LineKey | null; next: QueueEntry | null; said: string; onOpen: (k: LineKey, by: 'next' | 'pick') => void;
  exporting: ReturnType<typeof useExport>; children: ReactNode;
}) {
  const queueBox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = openRow(queueBox.current);
    if (row && queueBox.current) showIn(queueBox.current, row);
  }, [sel]);
  const backToQueue = () => {
    const row = openRow(queueBox.current);
    row?.scrollIntoView?.({ block: 'center' });
    row?.focus({ preventScroll: true });
  };
  const lost = nextLine(data.queue, sel, (e) => e.lost !== null && e.state !== 'awaiting-verdict');
  const left = leftToDo(data.queue, data.voices);
  const names = left.speakers.length > 3 ? `${left.speakers.slice(0, 3).join(', ')} and ${left.speakers.length - 3} more` : left.speakers.join(', ');
  const jump = `focus-ring ${s.jump}`;
  return (
    <div className={s.cols}>
      <div ref={queueBox} className={s.queue}>
        <VoiceQueue queue={data.queue} quests={data.status.quests} selected={sel} onSelect={(k) => onOpen(k, 'pick')} onExport={(q) => void exporting.run(q)} exportNotes={exporting.notes} />
      </div>
      <div className={s.column}>
        <span data-testid="voice-left"><MicroLabel mono tone="muted">
          {left.judge} {left.judge === 1 ? 'line waits' : 'lines wait'} for your verdict{left.voice ? ` · ${left.voice} ${left.voice === 1 ? 'waits' : 'wait'} for a voice (${names})` : ''}{left.takes ? ` · ${left.takes} ${left.takes === 1 ? 'needs' : 'need'} takes` : ''}
        </MicroLabel></span>
        <div className={s.bar}>
          <button type="button" className={`${jump} ${s.back}`} data-testid="voice-back-to-queue" onClick={backToQueue}>↑ Queue</button>
          <span role="status" data-testid="voice-just-judged" className={s.said}>{said}</span>
          <button type="button" className={jump} data-testid="voice-next-to-judge" disabled={!next} onClick={() => next && onOpen(next, 'next')}>
            {!next ? 'Nothing else waits for you' : next.state === 'awaiting-verdict' ? `Next to judge: ${next.lineId} →` : `Next to cast: ${next.speaker} →`}
          </button>
          {lost && <button type="button" className={jump} data-testid="voice-next-lost" onClick={() => onOpen(lost, 'next')}>Approval lost: {lost.lineId} →</button>}
        </div>
        {children}
      </div>
    </div>
  );
}
