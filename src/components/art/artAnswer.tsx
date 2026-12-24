'use client';

/** What is written under a picture: the recorded answer, and an old answer of this browser that never reached the record. */
import { RoomButton } from '@/components/workroom/controls';
import { TONE } from '@/components/workroom/tone';
import type { ArtImage } from '@/lib/games/art/artTypes';
import type { OldAnswer } from './oldDraft';

const WORDS: Readonly<Record<string, { say: string; ink: string }>> = {
  keep: { say: 'Kept', ink: TONE.ok },
  drop: { say: 'Dropped', ink: TONE.bad },
  iterate: { say: 'Asked for another version', ink: TONE.warn },
};

export const wordFor = (verdict: string) => WORDS[verdict] ?? { say: `Recorded as “${verdict}”`, ink: TONE.warn };

const text = { margin: 0, fontSize: 14, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' } as const;

/** `quiet`: say nothing for a picture with no entry, because the round already said it for all of them. */
export function RecordedAnswer({ image, quiet }: { image: ArtImage; quiet?: boolean }) {
  const { verdict, comment } = image;
  if (!verdict && !comment) return quiet ? null : <p data-testid="art-no-answer" style={{ ...text, color: 'var(--ink-3)' }}>No answer recorded</p>;
  const word = verdict ? wordFor(verdict) : null;
  return (
    <div data-testid="art-answer" style={{ display: 'grid', gap: 2 }}>
      <p style={{ ...text, fontWeight: 600, color: word?.ink ?? 'var(--ink-3)' }}>{word?.say ?? 'Comment only'}</p>
      {comment && <p style={{ ...text, color: 'var(--ink)' }}>{comment}</p>}
    </div>
  );
}

export function NotSent({ name, answer, onDismiss }: { name: string; answer: OldAnswer; onDismiss: () => void }) {
  const words = [answer.verdict ? wordFor(answer.verdict).say : '', answer.comment ?? ''].filter(Boolean).join(': ');
  return (
    <div data-testid="art-not-sent" role="group" aria-label={`Not sent for ${name}`}
      style={{ display: 'grid', gap: 4, justifyItems: 'start', paddingTop: 4, borderTop: '1px dashed var(--line)' }}>
      <p style={{ ...text, color: 'var(--partial-ink)' }}>Not sent</p>
      <p data-testid="art-not-sent-text" style={{ ...text, color: 'var(--ink)', userSelect: 'all' }}>{words}</p>
      <RoomButton quiet onClick={onDismiss} testId="art-dismiss">Dismiss</RoomButton>
    </div>
  );
}
