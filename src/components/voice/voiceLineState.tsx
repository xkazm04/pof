'use client';

/**
 * Where a line stands, in the queue and over the open line. An approval that no longer counts (the text, the speaker,
 * the cast voice or its settings changed after it: `staleReason`) is said as that, never as "no takes": the game may
 * still play the old take, and only a new take with a new approval proves the line again.
 */
import { StatusTag } from '@/components/ui/StatusTag';
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { LostApproval } from '@/lib/voice/room';
import { LOST_REASON_WORDS, type LineState, type QueueEntry } from '@/lib/voice/types';
import type { StatusLevel } from '@/lib/status-token';

const LINE_STATE: Record<LineState, { level: StatusLevel; word: string }> = {
  'no-takes': { level: 'warn', word: 'no takes' },
  'awaiting-verdict': { level: 'warn', word: 'awaiting verdict' },
  'all-rejected': { level: 'bad', word: 'all rejected' },
  proven: { level: 'ok', word: 'proven' },
};

/** `no-takes` counts current takes only, so its word is left out where an older approval or an audition says more. */
export function LineStateTags({ line }: { line: Pick<QueueEntry, 'state' | 'lost' | 'auditions'> }) {
  const s = LINE_STATE[line.state];
  return (
    <>
      {!(line.state === 'no-takes' && (line.lost || line.auditions > 0)) && <StatusTag level={s.level} word={s.word} />}
      {line.lost && (
        <span data-testid="voice-lost" data-reason={line.lost} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <StatusTag level="bad" word="approval lost" />
          <MicroLabel mono tone="muted">{LOST_REASON_WORDS[line.lost]}</MicroLabel>
        </span>
      )}
      {line.auditions > 0 && <span data-testid="voice-line-audition"><StatusTag level="warn" word={`${line.auditions} audition${line.auditions === 1 ? '' : 's'}`} /></span>}
    </>
  );
}

const day = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { dateStyle: 'medium' });

/** Over the open line: when it was approved, why that no longer counts, and the old words when the words changed. */
export function LostNote({ lost }: { lost: LostApproval }) {
  return (
    <div role="note" data-testid="voice-lost-note" style={{ display: 'grid', gap: 4, padding: '6px 9px', borderLeft: '3px solid var(--signal-bad-ink)', fontSize: 15, color: 'var(--ink)' }}>
      <span>You approved a take of this line{lost.approvedAt === null ? '' : ` on ${day(lost.approvedAt)}`}. It no longer counts: {LOST_REASON_WORDS[lost.reason]}. {lost.reason === 'audition' ? 'Cast a voice, then approve a take in it.' : 'Approve a new take to prove the line again.'}</span>
      {lost.reason === 'text-edited' && <span style={{ color: 'var(--ink-3)' }}>That take says: &ldquo;{lost.said}&rdquo;</span>}
    </div>
  );
}
