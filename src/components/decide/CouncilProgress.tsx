'use client';

/**
 * A live council run as one thin strip: the run's state and direction, then one chip per seat (its variant letter,
 * the seat while not blind, and its state as glyph + word). Polls `GET /api/council/runs/<id>` every
 * `UI_TIMEOUTS.pollInterval` until it finishes; `onFinished` then re-reads the studio, which lands the run as a round.
 */
import { useEffect, useRef, useState } from 'react';
import type { CouncilRun } from '@/lib/council/types';
import { UI_TIMEOUTS } from '@/lib/constants';
import { getRun } from './api';

const DONE = new Set(['done', 'failed', 'cancelled']);
const GLYPH: Record<string, string> = { pending: '○', running: '◐', done: '✓', failed: '✕', cancelled: '–' };

export function CouncilProgress({ runId, direction, onFinished, onProgress }: {
  runId: string; direction: string; onFinished: () => void;
  /** Each poll: finished outputs (done or failed) of all (the stage banner's "2 of 6 made"). */
  onProgress?: (runId: string, done: number, total: number) => void;
}) {
  const [run, setRun] = useState<CouncilRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const finished = useRef(onFinished);
  const progress = useRef(onProgress);
  useEffect(() => { finished.current = onFinished; progress.current = onProgress; });

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      const r = await getRun(runId);
      if (cancelled) return;
      if (r.ok) {
        setRun(r.data); setError(null);
        progress.current?.(runId, r.data.outputs.filter((o) => o.state === 'done' || o.state === 'failed').length, r.data.outputs.length);
      } else setError(r.error);
      if (r.ok && DONE.has(r.data.state)) { finished.current(); return; }
      timer = setTimeout(tick, UI_TIMEOUTS.pollInterval);
    };
    void tick();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [runId]);

  const seat = (seatId: string) => run?.seats.find((s) => s.id === seatId)?.label;
  const state = run?.state ?? 'starting';
  return (
    <div className="dc-council" role="status" aria-live="polite" data-run={runId}>
      <span className="dc-council-head"><span className="dc-spin" aria-hidden="true" />Council {state}</span>
      <span className="dc-council-dir" title={direction}>{direction}</span>
      {error && <span className="dc-error-text">Progress unavailable ({error}); retrying</span>}
      {run && (
        <ul className="dc-chips">
          {run.outputs.map((o) => (
            <li key={o.id} className="dc-chip" data-state={o.state} title={o.error}>
              <b>{o.label}</b>
              {!run.blind && <span>{seat(o.seatId) ?? o.seatId}</span>}
              <span aria-hidden="true">{GLYPH[o.state] ?? '○'}</span> {o.state}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
