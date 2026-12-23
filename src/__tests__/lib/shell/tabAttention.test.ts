/**
 * Tab attention (scan-sweep --challenge, shared-utility-hooks/B): the browser tab is the
 * operator's only ambient signal while minutes-long work runs in another window. The pure
 * reducer turns "what ended, and how" into a title + favicon tone that tells a failure from
 * a success and HOLDS the outcome until the tab is actually seen.
 */
import { describe, it, expect } from 'vitest';
import { oneShotLane, summarizeActivity, type ActivitySummary } from '@/components/layout-lab/activityModel';
import type { OneShotPhase } from '@/stores/oneShotJobStore';
import {
  fromLabActivity,
  initialTabAttention,
  reduceTabAttention,
  type TabAttentionState,
  type TabSignal,
} from '@/lib/shell/tabAttention';

const LINGER = 4000;

describe('tabAttention — several runs at once', () => {
  it('one failure is counted while the others still run, and stays when they end', () => {
    let s = reduceTabAttention(initialTabAttention('Lab'), { running: 2, ended: [] }, true, 0, LINGER);
    expect(s.title).toBe('(2 running) Lab');
    s = reduceTabAttention(s, { running: 1, ended: ['failed'] }, true, 1, LINGER);
    expect(s.title).toBe('(Running · 1 failed) Lab');
    expect(s.tone).toBe('error');
    s = reduceTabAttention(s, { running: 0, ended: ['done'] }, true, 2, LINGER);
    expect(s.title).toBe('(Failed) Lab');
  });
});

describe('tabAttention — latch until seen', () => {
  const failed: TabSignal = { running: 0, ended: ['failed'] };
  const quiet: TabSignal = { running: 0, ended: [] };

  it('an outcome that arrives while hidden holds past the linger, and lingers only once seen', () => {
    let s = reduceTabAttention(initialTabAttention('POF'), failed, false, 0, LINGER);
    expect(s.latched).toBe(true);
    s = reduceTabAttention(s, quiet, false, LINGER * 10, LINGER);
    expect(s.title).toBe('(Failed) POF');
    s = reduceTabAttention(s, quiet, true, LINGER * 10 + 1, LINGER);
    expect(s.latched).toBe(false);
    expect(s.title).toBe('(Failed) POF');
    s = reduceTabAttention(s, quiet, true, LINGER * 11 + 1, LINGER);
    expect(s.title).toBe('POF');
    expect(s.tone).toBe('none');
  });
});

describe('tabAttention — lab source (ActivitySummary)', () => {
  const lab = (phase: OneShotPhase): ActivitySummary => summarizeActivity({
    drain: { localDrain: null, lease: { held: false, scope: null, since: null, scopes: [] }, leaseProbe: 'ok' },
    oneShot: { phase, catalogId: 'spellbook', currentStepIndex: 0, totalSteps: 4, refinementTurns: 0 },
  });
  function runLab(...phases: OneShotPhase[]): TabAttentionState {
    let state = initialTabAttention('Lab');
    let prev: ActivitySummary | null = null;
    phases.forEach((p, i) => {
      const next = lab(p);
      state = reduceTabAttention(state, fromLabActivity(prev, next), true, 1000 + i, LINGER);
      prev = next;
    });
    return state;
  }

  it('the one-shot lane still speaks the labels this adapter reads', () => {
    expect(oneShotLane({ phase: 'failed', catalogId: 'x', currentStepIndex: 0, totalSteps: 1, refinementTurns: 0 }).state).toBe('attention');
  });

  it('running-here -> attention with a failed one-shot lane reads "(Failed)"', () => {
    const s = runLab('running', 'failed');
    expect(s.title).toBe('(Failed) Lab');
    expect(s.tone).toBe('error');
  });

  it('running-here -> attention awaiting the operator reads "(Needs you)"', () => {
    const s = runLab('proposing', 'awaitingRun');
    expect(s.title).toBe('(Needs you) Lab');
    expect(s.tone).toBe('attention');
  });

  it('running-here -> idle reads "(Done)"', () => {
    expect(runLab('running', 'completed').title).toBe('(Done) Lab');
  });

  it('idle -> idle leaves the base title', () => {
    const s = runLab('idle', 'idle');
    expect(s.title).toBe('Lab');
    expect(s.tone).toBe('none');
  });
});
