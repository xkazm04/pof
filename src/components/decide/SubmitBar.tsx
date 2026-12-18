'use client';

/**
 * The exploration's ONE Submit: verdicts, notes and a pick / override / next round go out together as one
 * `StudioSubmit`. Disabled when nothing changed or the combination cannot be sent (with the reason). Shows what the
 * submit did; a refusal comes back through `InlineErrorRetry`.
 */
import { useState } from 'react';
import Link from 'next/link';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import type { Exploration } from '@/lib/decision-studio/types';
import { decideUrls, postSubmit, type SubmitAck } from './api';
import { buildSubmit, draftProblem, type Draft } from './draft';

interface SubmitBarProps {
  gameId: string;
  exploration: Exploration;
  draft: Draft;
  /** Called with the server's answer; the parent clears the draft and re-reads. */
  onSubmitted: (ack: SubmitAck) => void;
}

export function SubmitBar({ gameId, exploration, draft, onSubmitted }: SubmitBarProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<SubmitAck | null>(null);
  const body = buildSubmit(exploration, draft);
  const problem = draftProblem(exploration, draft);

  const send = async () => {
    if (!body || problem) return;
    setBusy(true);
    setError(null);
    const r = await postSubmit(gameId, body);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setDone(r.data);
    onSubmitted(r.data);
  };

  return (
    <div className="dc-submit">
      <div className="dc-submit-row">
        <button type="button" className="dc-primary focus-ring" disabled={!body || !!problem || busy} onClick={() => void send()}>
          {busy ? 'Sending…' : 'Submit'}
        </button>
        <span className="dc-muted" role="note">
          {problem ?? (body ? 'Sends every change on this decision together.' : 'Nothing changed yet.')}
        </span>
      </div>
      {error && <InlineErrorRetry message={error} onRetry={() => void send()} onDismiss={() => setError(null)} />}
      {done && !error && (
        <p className="dc-done" role="status">
          {done.inboxId && <>Answer written. <Link href={decideUrls.floorPlan(gameId)}>Floor Plan updated</Link>. </>}
          {done.councilRunId && <>Council started (progress below). </>}
          {done.requestId && <>Asked my agent for the next round; it serves it from chat. </>}
          {!done.inboxId && !done.councilRunId && !done.requestId && <>Saved.</>}
        </p>
      )}
    </div>
  );
}
