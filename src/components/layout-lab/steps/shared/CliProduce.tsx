'use client';

import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { LabButton, LabTextarea, LabToggle } from '@/components/layout-lab/ui/controls';
import { useLiveProduceMode, type ProduceOutcome } from '@/components/layout-lab/labProduceMode';
import { useUnsent } from '@/hooks/useUnsent';
import { useStepPlace } from './stepPlace';
import { useDispatchPlan } from './useDispatchPlan';
import { describeDispatchPlan, ONE_SHOT_STEP_TASK_TYPE } from '@/lib/cli-spend/dispatchPlan';
import type { LabTheme } from '../../theme';

/**
 * Canonical "Produce" block shared by every pipeline step (CLAUDE.md → Shared Component Manifest).
 *
 * Rule 1 — every CLI/Produce component has a text area for user input + its OWN prompt logic
 * (the `buildPrompt` callback). Rule 4 — production reports a result, or the reason it failed
 * (`validate` / a rejecting `onComplete`), instead of silently doing nothing. Reuse this; do
 * not hand-roll a Produce panel.
 *
 * Dispatch is ASYNC by default: the button shows an in-flight "Dispatching…" state that guards
 * against double-dispatch, awaits `onComplete` (which may return a promise), and surfaces a
 * rejection/throw as the inline error reason — plus a "Retry with same prompt" affordance that
 * re-dispatches the exact prompt that just failed. This is the real enforcement path for Rule 4;
 * `sync` is an explicit opt-out kept only for legacy/test call sites. `onComplete` is still
 * INVOKED synchronously inside the click (the store write happens on the event), so a stub-mode
 * produce that writes its artifact synchronously still flips Acceptance immediately — only the
 * success/error message resolves on the microtask.
 */
export interface CliProduceProps {
  t: LabTheme;
  /** Dispatch button label (a ⚡ glyph is prefixed). */
  label: string;
  /** The step's own prompt logic — turns the user's direction into the CLI prompt. */
  buildPrompt: (direction: string) => string;
  /**
   * Called on a successful dispatch; the step flips its derived Acceptance here.
   * Receives the user's typed `direction` + the built `prompt` so generative steps
   * can stamp the batch they produce with the art direction (optional — zero-arg
   * handlers stay valid).
   *
   * Returning nothing (or a promise of nothing) means "recorded" — the long-standing
   * behaviour every stub step relies on. A handler that reaches a SERVER verdict returns a
   * {@link ProduceOutcome} instead: `{ ok: false, msg }` renders the server's own reason in
   * `cli-produce-result` rather than `✓ Recorded`, which is the only way a graded
   * `fail`/`deferred` can stop reading as a success (Rule 4 / "absence must never read as
   * exemption"). A THROW still means the dispatch itself failed, and only that offers retry.
   */
  onComplete: (ctx?: { direction: string; prompt: string }) => void | ProduceOutcome | Promise<void | ProduceOutcome>;
  /** What the production writes (UE row / asset / DB). Shown on success. */
  note?: string;
  placeholder?: string;
  defaultDirection?: string;
  rows?: number;
  /** Optional structured inputs (numbers/selects) rendered above the direction text area. */
  fields?: ReactNode;
  /** Return an error reason to block dispatch and report it (Rule 4). */
  validate?: (direction: string) => string | null;
  /**
   * Explicit opt-out to the legacy SYNCHRONOUS dispatch: no in-flight state, no
   * rejection surfacing. Async is the default (the real Rule 4 enforcement path);
   * `sync` is reserved for legacy/test call sites.
   */
  sync?: boolean;
  /**
   * Minimum time (ms) to hold the async in-flight "Dispatching…" state, so a fast
   * dispatch still reads as work happening. Async only; default 0 (resolve as soon
   * as `onComplete` does).
   */
  minDispatchMs?: number;
  /**
   * This step's dispatch can go through the REAL CLI seam when live produce is on
   * (`isCliEligible(archetype)`). Set it and the panel renders the mode switch + says, at
   * the point of produce, whether the next click writes a stub or spends model budget.
   * Absent → no switch (a step live mode would not change must not offer one).
   */
  liveEligible?: boolean;
  /**
   * Real artifacts this step's prompt CITES (one short line each, e.g.
   * `image · /api/visual-gen/asset/icon.png`). Rendered above the dispatch button so an
   * attachment can never ride into a prompt invisibly — the operator sees what the next
   * produce will be looking at, the same rule the Style DNA indicator follows.
   *
   * Building the prompt section itself stays the caller's job (`buildPrompt`); this is
   * display only. Empty/absent renders nothing.
   */
  attachments?: readonly string[];
}

/**
 * Fold a handler's return value into the inline result line. Anything that is not an
 * explicit `{ ok: false }` stays the long-standing success message, so every zero-arg /
 * void handler in the lab behaves byte-identically.
 */
function resultOf(outcome: ProduceOutcome | void, successMsg: string): { ok: boolean; msg: string } {
  if (outcome && typeof outcome === 'object' && 'ok' in outcome && outcome.ok === false) {
    return { ok: false, msg: outcome.msg?.trim() || 'Dispatch did not succeed' };
  }
  return { ok: true, msg: successMsg };
}

export function CliProduce({ t, label, buildPrompt, onComplete, note, placeholder, defaultDirection, rows = 4, fields, validate, sync, minDispatchMs, liveEligible, attachments }: CliProduceProps) {
  // Kept per step until it is changed back: a look at another step, the Matrix or a reload does not lose it.
  const place = useStepPlace();
  const [direction, setDirection] = useUnsent(place && `direction:${place}:${label}`, defaultDirection ?? '');
  const [showPrompt, setShowPrompt] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [dispatching, setDispatching] = useState(false);
  // The last dispatched context, so "Retry with same prompt" re-runs the EXACT prompt
  // that failed (not a rebuild from the — possibly since-edited — direction field).
  const [lastCtx, setLastCtx] = useState<{ direction: string; prompt: string } | null>(null);
  // Is the CURRENT failure one a retry could fix? A throw (transport/route error) is; a
  // server VERDICT is not — re-running the identical prompt would spawn a second billed
  // session and come back with the same grade.
  const [retryable, setRetryable] = useState(false);
  // Display-only mirror of the produce mode; the dispatch path re-reads it at click time.
  const [liveMode, setLiveMode] = useLiveProduceMode();
  const live = !!liveEligible && liveMode;
  // Only fetched once this step is actually in live mode — a stub produce spends nothing,
  // so it must not pay a request to be told so.
  const plan = useDispatchPlan(live, ONE_SHOT_STEP_TASK_TYPE);
  const planCopy = plan ? describeDispatchPlan(plan) : null;

  const successMsg = note ?? 'Recorded · step config + prompt saved to the pipeline.';

  async function runAsync(ctx: { direction: string; prompt: string }) {
    setDispatching(true);
    setResult(null);
    setRetryable(false);
    const started = Date.now();
    try {
      const outcome = await Promise.resolve(onComplete(ctx));
      const remaining = (minDispatchMs ?? 0) - (Date.now() - started);
      if (remaining > 0) await new Promise((r) => setTimeout(r, remaining));
      setResult(resultOf(outcome, successMsg));
      setRetryable(!!outcome && outcome.ok === false && outcome.retryable === true);
    } catch (e) {
      setResult({ ok: false, msg: e instanceof Error ? e.message : 'Dispatch failed' });
      setRetryable(true); // the dispatch itself failed — the same prompt is worth re-running
    } finally {
      setDispatching(false);
    }
  }

  function dispatch() {
    if (dispatching) return; // guard against double-dispatch while in flight
    let ctx: { direction: string; prompt: string };
    try {
      const err = validate?.(direction);
      // A refusal is not a failed dispatch: Retry would re-send the previous prompt past `validate`.
      if (err) { setResult({ ok: false, msg: err }); setRetryable(false); return; }
      ctx = { direction, prompt: buildPrompt(direction) };
    } catch (e) {
      // Rule 4: the step's own prompt logic threw in a click handler, where nothing would report it.
      setResult({ ok: false, msg: e instanceof Error ? e.message : 'Could not build the prompt' });
      setRetryable(false);
      return;
    }
    setLastCtx(ctx);

    if (sync) {
      // Legacy synchronous opt-out: still catches a throw so it never dies silently.
      setRetryable(false);
      try {
        const outcome = onComplete(ctx);
        setResult(resultOf(outcome as ProduceOutcome | void, successMsg));
      } catch (e) {
        setResult({ ok: false, msg: e instanceof Error ? e.message : 'Dispatch failed' });
        setRetryable(true);
      }
      return;
    }
    void runAsync(ctx);
  }

  function retry() {
    if (dispatching || !lastCtx) return;
    void runAsync(lastCtx);
  }

  const btnLabel = dispatching ? `⏳ Dispatching ${label}` : live ? `⚡ ${label} · LIVE` : `⚡ ${label}`;

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      {fields}
      <LabTextarea t={t} label="Direction (your input)" value={direction} onChange={setDirection} rows={rows} testId="cli-produce-direction"
        placeholder={placeholder ?? 'Steer this step — tone, constraints, references…'} />
      {/* What the next produce will actually be looking at. Only real served artifacts
          reach this list, so an empty step shows nothing rather than a false promise. */}
      {attachments && attachments.length > 0 && (
        <div data-testid="cli-produce-attachments" data-count={attachments.length}
          className={t.fontMono} style={{ fontSize: 13, color: t.muted, display: 'grid', gap: 2 }}>
          <span style={{ color: t.text }}>
            📎 Attached to this prompt — {attachments.length} artifact{attachments.length === 1 ? '' : 's'} on screen:
          </span>
          {attachments.map((a) => (
            <span key={a} data-testid="cli-produce-attachment" style={{ wordBreak: 'break-all' }}>· {a}</span>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <LabButton t={t} onClick={dispatch} disabled={dispatching} testId="cli-produce-run">{btnLabel}</LabButton>
        {/* The mode is legible AT THE POINT OF PRODUCE: the operator can see, without
            leaving the panel, whether this click writes a local stub or spends budget. */}
        {liveEligible && (
          <span data-testid="cli-produce-mode" data-mode={live ? 'live' : 'stub'}>
            <LabToggle t={t} checked={liveMode} onChange={setLiveMode} testId="cli-produce-mode-toggle"
              tone={live ? 'warn' : undefined}
              label={live ? 'Live CLI' : 'Stub'}
              hint={live ? 'runs a real Claude session — spends model budget' : 'writes locally · no model spend'} />
          </span>
        )}
        <button type="button" onClick={() => setShowPrompt((v) => !v)} aria-expanded={showPrompt} className={`focus-ring ${t.fontMono}`}
          style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: 14, color: t.muted, textDecoration: 'underline' }}>
          {showPrompt ? 'hide prompt' : 'view prompt'}
        </button>
      </div>
      {/* Honesty note (functional-honesty): the lab is the design/config surface — it records the
          step config + the exact prompt that drives Acceptance. The real asset is produced by a CLI
          session or the gate drain, not synchronously here. Keeps the UI from overclaiming. */}
      <span className={t.fontMono} style={{ fontSize: 13, color: live ? t.warn : t.muted, lineHeight: 1.5 }}>
        {live
          ? 'LIVE mode — this dispatch spawns a real Claude session on the prompt below, spends model budget, and adopts the artifact the server persists. Switch to Stub for a local, free write.'
          : 'Records this step’s config + the exact prompt that drives Acceptance. The asset itself is produced by a CLI session or the gate drain — not in this panel.'}
      </span>
      {/* "Spends model budget" names no model and no number. This does both — or says
          plainly that it can't, rather than implying a governed model or a $0.00 cost. */}
      {live && planCopy && (
        <span
          data-testid="cli-produce-plan"
          data-pinned={String(planCopy.pinned)}
          data-priced={String(planCopy.priced)}
          className={t.fontMono}
          style={{ fontSize: 13, color: planCopy.pinned ? t.muted : t.warn, lineHeight: 1.5 }}
        >
          Model: {planCopy.model} · Cost: {planCopy.cost}
        </span>
      )}
      {showPrompt && (
        <pre className={t.fontMono} style={{ fontSize: 14, color: t.muted, whiteSpace: 'pre-wrap', margin: 0, lineHeight: 1.55, padding: 10, border: `1px solid ${t.line}`, borderRadius: t.glass ? 8 : 0 }}>
          {buildPrompt(direction)}
        </pre>
      )}
      {/* One persistent live region, present before any dispatch, so a result/refusal mounting in it is announced. */}
      <div role="status" aria-live="polite" style={{ display: 'grid' }}>
      {dispatching ? (
        <div data-testid="cli-produce-dispatching" className={t.fontMono} style={{ fontSize: 14, color: t.muted, display: 'grid', gap: 2 }}>
          <span>Dispatching…</span>
          <span style={{ color: t.muted }}>CLI dispatch in flight…</span>
        </div>
      ) : (
      <AnimatePresence mode="wait" initial={false}>
        {result ? (
          <motion.span
            key={`${result.ok ? 'ok' : 'err'}-${result.msg}`}
            data-testid="cli-produce-result"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className={t.fontMono}
            style={{ fontSize: 14, color: result.ok ? t.ok : t.bad }}
          >
            {result.ok ? '✓ ' : '✗ '}{result.msg}
          </motion.span>
        ) : note ? (
          <motion.span
            key="note"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className={t.fontMono}
            style={{ fontSize: 14, color: t.muted }}
          >
            {note}
          </motion.span>
        ) : null}
      </AnimatePresence>
      )}
      </div>
      {/* Rule 4 — a failed DISPATCH can be retried with the EXACT prompt that failed.
          A server VERDICT is not a failed dispatch: the session already ran and was billed,
          and the same prompt would be graded the same way, so no retry is offered there. */}
      {!dispatching && result && !result.ok && retryable && lastCtx && (
        <button
          data-testid="cli-produce-retry"
          onClick={retry}
          className={t.fontMono}
          style={{
            justifySelf: 'start', marginTop: 2,
            background: 'none', border: `1px solid ${t.line}`, borderRadius: t.glass ? 6 : 0,
            cursor: 'pointer', fontSize: 13, color: t.text, padding: '4px 10px',
          }}
        >
          ↻ Retry with same prompt
        </button>
      )}
    </div>
  );
}
