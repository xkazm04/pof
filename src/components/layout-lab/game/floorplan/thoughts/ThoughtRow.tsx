'use client';

/**
 * One thought as a line, two ways:
 *  - `ThoughtLine` (a room's "Working on" strip): the state mark, the title, "Part 2 of 3: Animations" or "Waiting for
 *    you: …", and since when; the whole line opens the thought.
 *  - `ThoughtRow` (home's "Ready for your review"): the title, the part or the reason it stopped, the kind, and Open;
 *    a stuck or interrupted thought also offers Resume.
 * The state mark is a shape as well as a colour (live dot, hollow review ring, square stop), never hue alone.
 */
import { useState } from 'react';
import type { Thought } from '@pof-std/contracts';
import { THOUGHT_KIND_LABEL } from '@pof-std/contracts';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { sinceWords } from '../productionModel';
import { RESUMABLE, STATE_WORD, TROUBLE, currentPart, partWords, reasonOf, toReviewOf, troubleOf } from './thoughtModel';
import { useThoughtMoves } from './useThoughtMoves';

export function StateMark({ t }: { t: Thought }) {
  return <i aria-hidden className="fp-tmark" data-state={t.state} />;
}

export function ThoughtLine({ t, asOf, onOpen }: { t: Thought; asOf: string; onOpen: (id: string) => void }) {
  const what = TROUBLE.has(t.state) ? `${STATE_WORD[t.state]}: ${reasonOf(t)}` : partWords(t);
  const since = sinceWords(t.updatedAt, asOf);
  return (
    <li className="fp-tline" data-state={t.state}>
      <button type="button" className="fp-tline-hit focus-ring" onClick={() => onOpen(t.id)}
        aria-label={`${STATE_WORD[t.state]}: ${t.title}. ${what}. ${since}. Open.`}>
        <StateMark t={t} />
        <span className="fp-tline-title">{t.title}</span>
        <span className="fp-tline-part">{what}</span>
        <span className="fp-tline-when">{since}</span>
      </button>
    </li>
  );
}

export function ThoughtRow({ t, onOpen, onResume, resuming }: {
  t: Thought; onOpen: (id: string) => void; onResume: (id: string) => void; resuming: boolean;
}) {
  const stopped = TROUBLE.has(t.state);
  const part = currentPart(t);
  return (
    <li className="fp-trow" data-state={t.state} data-thought={t.id}>
      <StateMark t={t} />
      <div className="fp-trow-text">
        <b>{t.title}</b>
        <span className="fp-trow-sub">
          {stopped ? `${STATE_WORD[t.state]}: ${reasonOf(t)}` : part?.title ?? STATE_WORD[t.state]}
          <span className="fp-trow-kind"> · {THOUGHT_KIND_LABEL[t.kind]}</span>
        </span>
      </div>
      <span className="fp-trow-acts">
        {RESUMABLE.has(t.state) && (
          <button type="button" className="fp-btn fp-btn-sm focus-ring" disabled={resuming} onClick={() => onResume(t.id)}
            aria-label={`Resume ${t.title}`}>
            {resuming ? 'Sending…' : 'Resume'}
          </button>
        )}
        <button type="button" className="fp-btn fp-btn-sm fp-btn-quiet focus-ring" onClick={() => onOpen(t.id)} aria-label={`Open ${t.title}`}>
          Open
        </button>
      </span>
    </li>
  );
}

/**
 * Home's "Ready for your review": the thoughts waiting on a review, then the stuck, interrupted and failed ones with
 * their reason. Drawn only when something waits; the first `limit` rows show, the rest behind "Show all N".
 */
export function ReadySection({ gameId, thoughts, onOpen, limit = 3 }: {
  gameId: string; thoughts: Thought[]; onOpen: (id: string) => void; limit?: number;
}) {
  const moves = useThoughtMoves(gameId);
  const [more, setMore] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  const resume = (id: string) => { setLast(id); void moves.resume(id); };
  const rows = [...toReviewOf(thoughts), ...troubleOf(thoughts)];
  if (!rows.length) return null;
  const shown = more ? rows : rows.slice(0, limit);
  return (
    <section className="fp-qlist fp-ready" aria-label="Ready for your review" data-testid="fp-thought-ready">
      <div className="fp-qlist-head"><h4>Ready for your review</h4></div>
      <ol className="fp-trows">
        {shown.map((t) => (
          <ThoughtRow key={t.id} t={t} onOpen={onOpen} onResume={resume} resuming={moves.busy === `resume:${t.id}`} />
        ))}
      </ol>
      {rows.length > limit && (
        <button type="button" className="fp-qlist-toggle focus-ring" aria-expanded={more} onClick={() => setMore((m) => !m)}>
          {more ? 'Show fewer' : `Show all ${rows.length}`}
        </button>
      )}
      {moves.error && <InlineErrorRetry message={moves.error} onRetry={() => { if (last) resume(last); }} onDismiss={moves.dismiss} dense />}
    </section>
  );
}
