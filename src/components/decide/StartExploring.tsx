'use client';

/**
 * A decision with no exploration: open one (`POST .../studio/explorations`, operator-guarded: a same-origin page
 * passes in local mode, and a server with `POF_OPERATOR_TOKEN` refuses it with the reason shown), then, when a first
 * direction is given, ask for round 1 through the gated submit (`more`).
 */
import { useState } from 'react';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import type { CouncilPreset, OutputKind } from '@/lib/council/types';
import { postExploration, postSubmit } from './api';

interface StartExploringProps {
  gameId: string;
  dimension: string;
  question?: string;
  presets: CouncilPreset[];
  onStarted: () => void;
}

export function StartExploring({ gameId, dimension, question: q0, presets, onStarted }: StartExploringProps) {
  const [question, setQuestion] = useState(q0 ?? '');
  const [direction, setDirection] = useState('');
  const [preset, setPreset] = useState('');
  const [kind, setKind] = useState<OutputKind>('text');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The exploration opened but round 1 was refused: a retry must not open it again (409). */
  const [openedOnly, setOpenedOnly] = useState(false);

  const start = async () => {
    setBusy(true);
    setError(null);
    const opened = await postExploration(gameId, dimension, question.trim());
    if (!opened.ok) { setBusy(false); setError(opened.error); return; }
    if (direction.trim()) {
      const more = { direction: direction.trim(), ...(preset ? { preset, kind } : {}) };
      const r = await postSubmit(gameId, { explorationId: opened.data.exploration.id, verdicts: [], more });
      if (!r.ok) {
        setBusy(false);
        setOpenedOnly(true);
        setError(`The exploration is open, but the first round was not asked for: ${r.error}. Retry opens it; ask again from its direction bar.`);
        return;
      }
    }
    setBusy(false);
    onStarted();
  };

  return (
    <form className="dc-start" aria-label="Start exploring" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <h3>Nothing to compare yet</h3>
      <p className="dc-start-lede">Open this decision for variants. Give the first round a direction now, or leave it empty and ask later from the dock.</p>
      <label className="dc-field">
        <span>Question</span>
        <input type="text" required value={question} maxLength={500} onChange={(e) => setQuestion(e.target.value)} />
      </label>
      <label className="dc-field">
        <span>First direction (optional)</span>
        <textarea rows={2} value={direction} maxLength={4000} onChange={(e) => setDirection(e.target.value)} />
      </label>
      <div className="dc-field-row">
        <label className="dc-field">
          <span>Who makes it</span>
          <select className="dc-select" value={preset} onChange={(e) => setPreset(e.target.value)}>
            <option value="">Ask my agent</option>
            {presets.map((p) => <option key={p.id} value={p.id}>Council: {p.label}</option>)}
          </select>
        </label>
        <label className="dc-field">
          <span>Kind</span>
          <select className="dc-select" value={kind} disabled={!preset} onChange={(e) => setKind(e.target.value as OutputKind)}>
            <option value="text">text</option><option value="image">image</option><option value="spike">spike</option>
          </select>
        </label>
      </div>
      <button type="submit" className="dc-btn dc-btn-primary focus-ring" disabled={busy || !question.trim()}>{busy ? 'Starting…' : 'Start exploring'}</button>
      {error && <InlineErrorRetry message={error} onRetry={openedOnly ? onStarted : () => void start()} onDismiss={() => setError(null)} />}
    </form>
  );
}
