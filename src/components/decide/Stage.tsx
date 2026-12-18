'use client';

/**
 * The open decision: its question, the status's answer / proposal, then (with an exploration) its rounds newest
 * first, the live council runs, the direction bar and the ONE Submit; without one, the "Start exploring" form.
 */
import { useState } from 'react';
import type { CouncilPreset } from '@/lib/council/types';
import type { Exploration } from '@/lib/decision-studio/types';
import type { StudioCouncilRunRow, SubmitAck } from './api';
import { CouncilProgress } from './CouncilProgress';
import { DirectionBar } from './DirectionBar';
import { emptyDraft, type Draft } from './draft';
import type { RosterRow } from './rosterModel';
import { RoundView } from './RoundView';
import { StartExploring } from './StartExploring';
import { StateMark } from './StateMark';
import { SubmitBar } from './SubmitBar';

interface StageProps {
  gameId: string;
  row: RosterRow;
  presets: CouncilPreset[];
  councilRuns: StudioCouncilRunRow[];
  onChanged: () => void;
}

export function Stage({ gameId, row, presets, councilRuns, onChanged }: StageProps) {
  const ex = row.exploration;
  return (
    <main className="dc-stage" aria-labelledby="dc-stage-title">
      <header className="dc-stage-head">
        <p className="dc-muted">{row.dimension}</p>
        <h2 id="dc-stage-title">{ex?.question ?? row.question ?? row.label}</h2>
        {row.decisionState && <StateMark state={row.decisionState} />}
        {row.answer && <p className="dc-answer"><b>Answer:</b> {row.answer}</p>}
        {!row.answer && row.proposal && <p className="dc-answer"><b>Proposed:</b> {row.proposal}</p>}
      </header>
      {ex
        ? <ExplorationView key={ex.id} gameId={gameId} exploration={ex} presets={presets} councilRuns={councilRuns} onChanged={onChanged} />
        : <StartExploring gameId={gameId} dimension={row.dimension} question={row.question} presets={presets} onStarted={onChanged} />}
    </main>
  );
}

interface ExplorationViewProps {
  gameId: string;
  exploration: Exploration;
  presets: CouncilPreset[];
  councilRuns: StudioCouncilRunRow[];
  onChanged: () => void;
}

export function ExplorationView({ gameId, exploration: ex, presets, councilRuns, onChanged }: ExplorationViewProps) {
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [started, setStarted] = useState<{ runId: string; direction: string }[]>([]);
  const rounds = [...ex.rounds].sort((a, b) => b.n - a.n);
  const live = [
    ...councilRuns.filter((r) => r.explorationId === ex.id && r.state === 'running').map((r) => ({ runId: r.runId, direction: r.direction })),
    ...started,
  ].filter((r, i, all) => all.findIndex((o) => o.runId === r.runId) === i);

  const onSubmitted = (ack: SubmitAck) => {
    if (ack.councilRunId) setStarted((s) => [...s, { runId: ack.councilRunId as string, direction: draft.direction.trim() }]);
    setDraft(emptyDraft());
    onChanged();
  };
  const onRunFinished = (runId: string) => {
    setStarted((s) => s.filter((r) => r.runId !== runId));
    onChanged();
  };

  return (
    <>
      <p><StateMark state={ex.state === 'exploring' ? 'exploring' : ex.state} /> <span className="dc-muted">{ex.rounds.length} round{ex.rounds.length === 1 ? '' : 's'}</span></p>
      {live.map((r) => <CouncilProgress key={r.runId} runId={r.runId} direction={r.direction} onFinished={() => onRunFinished(r.runId)} />)}
      {rounds.length === 0 && live.length === 0 && <p className="dc-muted">No rounds yet. Ask for the first one below.</p>}
      {rounds.map((round) => <RoundView key={round.id} gameId={gameId} exploration={ex} round={round} draft={draft} onDraft={setDraft} />)}
      <section className="dc-dock" aria-label="Direction and submit">
        <DirectionBar draft={draft} presets={presets} locked={ex.state !== 'exploring'} onDraft={setDraft} />
        <SubmitBar gameId={gameId} exploration={ex} draft={draft} onSubmitted={onSubmitted} />
      </section>
    </>
  );
}
