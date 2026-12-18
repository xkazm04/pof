'use client';

/**
 * A live council run: polls `GET /api/council/runs/<id>` every `UI_TIMEOUTS.pollInterval` until it finishes, showing
 * each seat's state (blind runs show labels only). When it ends, `onFinished` re-reads the studio, whose read lands
 * the finished run as a round.
 */
import { useEffect, useRef, useState } from 'react';
import type { CouncilRun } from '@/lib/council/types';
import { UI_TIMEOUTS } from '@/lib/constants';
import { getRun } from './api';
import { StateMark } from './StateMark';

const DONE = new Set(['done', 'failed', 'cancelled']);
const TONE: Record<string, string> = { pending: 'open', running: 'exploring', done: 'confirmed', failed: 'blocked' };

export function CouncilProgress({ runId, direction, onFinished }: { runId: string; direction: string; onFinished: () => void }) {
  const [run, setRun] = useState<CouncilRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finished = useRef(onFinished);
  useEffect(() => { finished.current = onFinished; });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const r = await getRun(runId);
      if (cancelled) return;
      if (r.ok) { setRun(r.data); setError(null); } else setError(r.error);
      if (r.ok && DONE.has(r.data.state)) { finished.current(); return; }
      timer = setTimeout(tick, UI_TIMEOUTS.pollInterval);
    };
    void tick();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [runId]);

  const seat = (seatId: string) => run?.seats.find((s) => s.id === seatId)?.label;
  return (
    <div className="dc-progress" role="status" aria-live="polite" data-run={runId}>
      <p>
        <StateMark state={run ? (TONE[run.state] ?? 'open') : 'open'} word={`council ${run?.state ?? 'starting'}`} />{' '}
        <span className="dc-muted">{direction}</span>
      </p>
      {error && <p className="dc-error-text">Progress unavailable: {error} (retrying)</p>}
      {run && (
        <ul className="dc-seats">
          {run.outputs.map((o) => (
            <li key={o.id}>
              <span className="dc-variant-label">{o.label}</span> {seat(o.seatId) ?? (run.blind ? 'blind seat' : o.seatId)}{' '}
              <StateMark state={TONE[o.state] ?? 'open'} word={o.state} />
              {o.error && <span className="dc-error-text"> {o.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
