'use client';

import { useMemo, useState } from 'react';
import type { LabTheme } from './theme';
import type { EntityRollup } from '@/lib/catalog/rollup';
import { pickNextActionableStep, type StepStatus } from './nextActionableStep';
import { drainableCount, unsettleable } from './coachSettlement';
import type { SettleSpec, SettleVerdict } from '@/lib/catalog/stepSettlement';
import { NextStepCoachMore } from './NextStepCoachMore';
import type { StepDrift } from './hooks/useEntityArtifacts';
import { plainEntitySummary, STATUS_GLOSSARY } from './labGlossary';
import { doneHeadline, type DoneProvenance } from './coachProvenance';
import { statusColor } from './statusLanguage';
import { Panel } from './ui/Panel';
import { Button } from './ui/Button';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';

interface NextStepCoachProps {
  t: LabTheme;
  steps: string[];
  statusByStep: (step: string, index: number) => StepStatus;
  rollup: EntityRollup;
  /** Jump to the recommended step. */
  onJump: (index: number) => void;
  /**
   * The concrete checker reason for a step, if one is known (from the derived
   * artifacts). Surfaced verbatim for a fail/deferred next step so the coach says
   * WHY, not a generic hint. Returns undefined when no reason is available → the
   * generic plain-language hint is kept (we never invent text).
   */
  reasonForStep?: (step: string, index: number) => string | undefined;
  /**
   * The step's verdict (status/tier/reason — the derived artifact). When given, the ladder skips
   * rows nothing can settle (as the MCP loop does), the pick names the act that settles it, and
   * the drain counts only gates the live drain can reach. Absent → today's picks and copy.
   */
  verdictOf?: (step: string) => SettleVerdict | null | undefined;
  /** The pipeline's step specs (packaging steps settle via the settle route, never the drain). */
  stepSpecs?: readonly SettleSpec[];
  /**
   * Steps whose local verdict contradicts the server's (`deriveEntityArtifacts`'s
   * `driftByStep`). Feeds the shared ladder's `drift` rung so this coach and the
   * cross-catalog GlobalCoach can never name different next steps for one entity.
   */
  driftByStep?: ReadonlyMap<string, StepDrift>;
  /** When true, the coach also renders a one-sentence plain-language rollup summary. */
  plainMode: boolean;
  /** Toggle plain-language mode (also rendered by the coach). */
  onTogglePlainMode: () => void;
  /** Drain this entity's deferred L3/L4 gates (relocated here from the old in-canvas PipelineRollup). */
  onDrain?: () => void;
  draining?: boolean;
  /**
   * The server artifact fetch FAILED (verbatim reason). While it is set the coach must
   * NOT recommend work: an absent artifact means UNKNOWN, not "never produced", and
   * coaching "start this" could send the operator to re-produce over server truth.
   */
  serverError?: string | null;
  /** Retry the failed artifact fetch (paired with {@link NextStepCoachProps.serverError}). */
  onRetryLoad?: () => void;
  /**
   * Audited provenance behind this entity's passes (`summarizeDoneProvenance` over
   * `step-facts.json`). Used ONLY in the terminal "nothing left to do" state, where an
   * unqualified "All done." would re-assert at the entity level exactly the overclaim the
   * per-step `ProvenanceStrip` exists to remove. Omit it and the terminal copy is unchanged.
   *
   * Display only — it can never move a verdict or reorder the ladder.
   */
  doneProvenance?: DoneProvenance;
}

/**
 * Per-entity coach. Default state is ONE compact row — the next action + its
 * primary button — because the left pipeline sidebar already carries the full
 * per-step status. A disclosure toggle expands a "more" region with the
 * plain-language switch (+ summary) and the deferred-gate drainer.
 *
 * Reads the same derived statuses the rail and matrix do, ranked through the ONE
 * shared ladder in `coachLadder.ts` — so it can never contradict the cross-catalog
 * `GlobalCoach` rendered above it. No new truth source.
 */
export function NextStepCoach({
  t, steps, statusByStep, rollup, onJump, plainMode, onTogglePlainMode, onDrain, draining, reasonForStep, driftByStep,
  serverError = null, onRetryLoad, doneProvenance, verdictOf, stepSpecs,
}: NextStepCoachProps) {
  const [expanded, setExpanded] = useState(false);
  const { next, stuck, drainable } = useMemo(() => {
    const specOf = (s: string) => stepSpecs?.find((x) => x.label === s);
    const known = verdictOf ? steps.flatMap((s) => { const v = verdictOf(s); return v ? [{ ...v, step: s }] : []; }) : [];
    return {
      next: pickNextActionableStep(steps, statusByStep, driftByStep, verdictOf, specOf),
      stuck: verdictOf ? unsettleable(steps, verdictOf, specOf) : [],
      drainable: verdictOf ? drainableCount(known, specOf) : null,
    };
  }, [steps, statusByStep, driftByStep, verdictOf, stepSpecs]);
  // Terminal state only: what the passes are actually standing on. Absent → "All done."
  // Rows nothing can settle are not "done" — say so rather than celebrate over them.
  const done = !next && doneProvenance ? doneHeadline(doneProvenance) : null;
  const heldOut = !next && stuck.length > 0;

  // A known verdict: the hint IS the settling act, built from its own reason (coachActionFor).
  // Otherwise prefer the concrete checker reason for a fail/deferred step over the generic
  // hint — but only when one is actually available (never invent text).
  const reasonOf = reasonForStep ?? (verdictOf ? (s: string) => verdictOf(s)?.reason : undefined);
  const concreteReason =
    next && !next.settlement && (next.status === 'fail' || next.status === 'deferred')
      ? reasonOf?.(next.step, next.index)
      : undefined;
  const shownHint = concreteReason ?? next?.plainHint;

  // A drift pick's own status is a (contradicted) pass/fail, so tint it by the
  // ladder rung instead — "needs review" is the honest signal, not "passed".
  // An unproven "done" is tinted `warn`, not `ok` — a green rail beside "can't prove it"
  // would let the colour contradict the sentence.
  const tint = !next
    ? ((done && !done.verified) || heldOut ? t.warn : t.ok)
    : next.priority === 'drift' ? t.warn : statusColor(next.status, t);
  const nextIsDeferred = next?.cta === 'drain';
  // Count only what the L3/L4 drain can settle when verdicts are known (an L2 deferral is the settle passes').
  const drainCount = drainable ?? rollup.deferred;
  const canDrain = !!onDrain && drainCount > 0;
  const drainLabel = draining
    ? 'Running…'
    : `Run ${drainCount} deferred gate${drainCount > 1 ? 's' : ''}`;

  // Fetch failed → say so and offer a retry. Recommending a step here would be a guess
  // built on statuses we could not read (every unfetched step looks `unproduced`).
  if (serverError) {
    // No live region here: InlineErrorRetry is already role="alert", and nesting it inside a
    // polite status region made the failure announce twice.
    return (
      <Panel
        data-testid="next-step-coach"
        data-coach-state="error"
        glass={t.glass}
        style={{
          display: 'flex', flexDirection: 'column', gap: 'var(--lab-s2)',
          padding: 'var(--lab-s2) var(--lab-s4)', marginBottom: 'var(--lab-s4)',
          borderLeft: `4px solid ${t.bad}`,
        }}
      >
        <InlineErrorRetry
          message={`Can't advise — server status didn't load: ${serverError}`}
          onRetry={() => onRetryLoad?.()}
        />
      </Panel>
    );
  }

  const ctaStyle = {
    flexShrink: 0, fontWeight: 600,
    background: tint, color: 'var(--lab-on-accent)', border: `1px solid ${tint}`,
  } as const;

  return (
    <Panel
      data-testid="next-step-coach"
      glass={t.glass}
      style={{
        display: 'flex', flexDirection: 'column', gap: 'var(--lab-s2)',
        padding: 'var(--lab-s2) var(--lab-s4)',
        marginBottom: 'var(--lab-s4)',
        borderLeft: `4px solid ${tint}`,
      }}
    >
      {/* Compact row (default). The message takes the slack so the CTA + disclosure sit at the right; when it
          would get less than a readable width, the row wraps instead. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lab-s2) var(--lab-s3)', minWidth: 0 }}>
        <span
          className={t.fontMono}
          style={{
            fontSize: 'var(--lab-fs-xs)', letterSpacing: '0.1em', textTransform: 'uppercase',
            color: 'var(--lab-muted)', flexShrink: 0,
          }}
        >
          What to do next
        </span>

        {/* The ONE live region: only the advice sentence. The CTA and the disclosure sit
            outside it, so a status change announces what changed, not every button label. */}
        <span role="status" aria-live="polite" data-testid="next-step-coach-live" style={{ flex: '1 1 220px', minWidth: 0, display: 'flex' }}>
        {next ? (
          <span
            title={`${next.actionWord}: ${next.step} — ${shownHint}`}
            style={{ flex: 1, minWidth: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            <strong style={{ color: 'var(--lab-ink-deep)', fontWeight: 600 }}>{next.actionWord}:</strong>{' '}
            <span data-testid="next-step-name">{next.step}</span>
            <span data-testid="next-step-reason" style={{ color: 'var(--lab-muted)' }}> &mdash; {shownHint}</span>
          </span>
        ) : (
          <span
            data-testid="coach-done"
            data-verified={heldOut ? 'false' : done ? String(done.verified) : 'unknown'}
            title={done && !done.verified ? done.detail : undefined}
            style={{ flex: 1, minWidth: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            <strong style={{ color: 'var(--lab-ink-deep)', fontWeight: 600 }}>
              {heldOut ? 'Nothing left the coach can settle.' : done ? done.headline : 'All done.'}
            </strong>{' '}
            <span data-testid="coach-done-detail" style={{ color: 'var(--lab-muted)' }}>
              {heldOut
                ? `${stuck.length} step${stuck.length === 1 ? '' : 's'} cannot be graded here (UNGRADED) — see more.`
                : done && !done.verified ? done.detail : STATUS_GLOSSARY.pass.plain}
            </span>
          </span>
        )}
        </span>

        {/* Terminal state with unproven passes: the weakest link is the only honest next
            move, so it gets the same jump affordance an actionable step would. */}
        {!next && done && !done.verified && doneProvenance?.weakest && (
          <Button
            onClick={() => onJump(doneProvenance.weakest!.index)}
            data-testid="coach-weakest-jump"
            ariaLabel={`Open the weakest step, ${doneProvenance.weakest.step}`}
            mono
            style={ctaStyle}
          >
            Open weakest &rarr;
          </Button>
        )}

        {/* Primary CTA: drain when the next step is itself deferred, otherwise jump to it. */}
        {next && (nextIsDeferred && canDrain ? (
          <Button
            onClick={onDrain}
            disabled={draining}
            data-testid="next-step-drain"
            ariaLabel={drainLabel}
            mono
            style={{ ...ctaStyle, opacity: draining ? 0.6 : 1, cursor: draining ? 'wait' : 'pointer' }}
          >
            {drainLabel}
          </Button>
        ) : (
          <Button
            onClick={() => onJump(next.index)}
            data-testid="next-step-jump"
            ariaLabel={`Jump to step ${next.step}`}
            mono
            style={ctaStyle}
          >
            Open this step &rarr;
          </Button>
        ))}

        {/* Disclosure: reveals the plain-language switch + drainer when there's more to see. */}
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls="next-step-coach-more"
          aria-label={expanded ? 'Hide details' : 'Show details'}
          data-testid="coach-expand"
          className={`focus-ring ${t.fontMono}`}
          style={{
            flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 'var(--lab-s1)',
            fontSize: 'var(--lab-fs-xs)', padding: 'var(--lab-s1) var(--lab-s2)',
            border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)',
            background: 'transparent', color: 'var(--lab-muted)', cursor: 'pointer',
          }}
        >
          <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>{expanded ? 'less' : 'more'}
        </button>
      </div>

      {/* Expanded "more information" region. */}
      {expanded && (
        <NextStepCoachMore
          t={t}
          plainMode={plainMode}
          onTogglePlainMode={onTogglePlainMode}
          // Drain stays reachable here whenever it isn't already the compact CTA.
          drain={canDrain && !nextIsDeferred ? { onDrain: onDrain!, draining, label: drainLabel } : undefined}
          summary={plainEntitySummary(rollup, drainable)}
          unsettleable={stuck}
        />
      )}
    </Panel>
  );
}
