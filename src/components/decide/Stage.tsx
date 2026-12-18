'use client';

/**
 * The open decision under the top bar. With an exploration: the round switcher, any live council run as a thin strip,
 * the shown round's gallery (the newest by default) and the feedback dock. Without one: "Start exploring".
 */
import { useState } from 'react';
import type { CouncilPreset } from '@/lib/council/types';
import type { Exploration, StudioSubmit } from '@/lib/decision-studio/types';
import type { StudioCouncilRunRow, SubmitAck } from './api';
import { CouncilProgress } from './CouncilProgress';
import { Dock } from './Dock';
import { emptyDraft, type Draft } from './draft';
import { Gallery } from './Gallery';
import type { RosterRow } from './rosterModel';
import { RoundBar } from './RoundBar';
import { StartExploring } from './StartExploring';

interface StageProps {
  gameId: string;
  row: RosterRow;
  presets: CouncilPreset[];
  councilRuns: StudioCouncilRunRow[];
  onChanged: () => void;
  /** After a successful submit (the page confirms and moves on to the next open decision). */
  onSaved?: (sent: StudioSubmit, ack: SubmitAck) => void;
  onSkip?: () => void;
  /** The owner's unsent choices, reported on every change (the "Open with" hand-off includes them). */
  onDraftChange?: (d: Draft) => void;
}

export function Stage({ gameId, row, presets, councilRuns, onChanged, onSaved, onSkip, onDraftChange }: StageProps) {
  const ex = row.exploration;
  return ex
    ? <ExplorationView key={ex.id} gameId={gameId} exploration={ex} councilRuns={councilRuns} onChanged={onChanged} onSaved={onSaved} onSkip={onSkip} onDraftChange={onDraftChange} />
    : <StartExploring gameId={gameId} dimension={row.dimension} question={row.question} presets={presets} onStarted={onChanged} />;
}

interface ExplorationViewProps {
  gameId: string;
  exploration: Exploration;
  /** Unused since the dock lost its next-round controls (kept so callers need not change). */
  presets?: CouncilPreset[];
  councilRuns: StudioCouncilRunRow[];
  onChanged: () => void;
  onSaved?: (sent: StudioSubmit, ack: SubmitAck) => void;
  onSkip?: () => void;
  onDraftChange?: (d: Draft) => void;
}

export function ExplorationView({ gameId, exploration: ex, councilRuns, onChanged, onSaved, onSkip, onDraftChange }: ExplorationViewProps) {
  const [draft, setDraftState] = useState<Draft>(emptyDraft);
  const setDraft = (d: Draft) => { setDraftState(d); onDraftChange?.(d); };
  const [started, setStarted] = useState<{ runId: string; direction: string }[]>([]);
  /** The round on screen; `null` follows the newest, so a round that lands while open shows up. */
  const [shownId, setShownId] = useState<string | null>(null);
  const rounds = [...ex.rounds].sort((a, b) => b.n - a.n);
  const shown = rounds.find((r) => r.id === shownId) ?? rounds[0];
  const live = [
    ...councilRuns.filter((r) => r.explorationId === ex.id && r.state === 'running').map((r) => ({ runId: r.runId, direction: r.direction })),
    ...started,
  ].filter((r, i, all) => all.findIndex((o) => o.runId === r.runId) === i);

  const onSubmitted = (ack: SubmitAck, sent: StudioSubmit) => {
    if (ack.councilRunId) setStarted((s) => [...s, { runId: ack.councilRunId as string, direction: sent.more?.direction ?? draft.note.trim() }]);
    setDraft(emptyDraft());
    onChanged();
    onSaved?.(sent, ack);
  };
  const onRunFinished = (runId: string) => {
    setStarted((s) => s.filter((r) => r.runId !== runId));
    setShownId(null);
    onChanged();
  };

  return (
    <div className="dc-stage" data-exploration={ex.id}>
      {shown && (
        <RoundBar rounds={rounds} shown={shown} blind={shown.blind && ex.state !== 'picked'}
          onShow={(id) => setShownId(id === rounds[0]?.id ? null : id)} />
      )}
      {shown
        ? <Gallery key={shown.id} gameId={gameId} exploration={ex} round={shown} draft={draft} onDraft={setDraft} />
        : <p className="dc-empty">{live.length ? 'The first round is being made.' : 'No rounds yet. Say what the first round should try, below.'}</p>}
      <Dock gameId={gameId} exploration={ex} draft={draft} onDraft={setDraft} onSubmitted={onSubmitted} onSkip={onSkip}
        strip={live.length > 0 && live.map((r) => <CouncilProgress key={r.runId} runId={r.runId} direction={r.direction} onFinished={() => onRunFinished(r.runId)} />)} />
    </div>
  );
}
