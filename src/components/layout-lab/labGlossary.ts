/**
 * Plain-language glossary for the catalog→UE pipeline UI.
 *
 * The lab speaks engineer (L0–L4 tiers, deferred, drain, config-complete) — fine
 * for power users, opaque for the artists/writers/designers who actually drive
 * content. This module turns each jargon term into:
 *   - `short`: a one-word/short-phrase label (chip-sized)
 *   - `plain`: a one-sentence human definition (tooltip / coach copy)
 *
 * It is read-only and pure — no React, no truth source. Its consumers are the NextStepCoach
 * banner (`STATUS_GLOSSARY`, `plainEntitySummary`); the app-wide jargon tooltip (`TermChip`)
 * reads `@/lib/blueprint-glossary`, not this file.
 */

import type { AcceptanceTier, AcceptanceStatus } from '@/lib/catalog/acceptance/types';

export interface GlossaryEntry {
  /** Chip-sized label (1–3 words). */
  short: string;
  /** One-sentence plain-language definition. */
  plain: string;
}

/** Status words used everywhere in the lab. */
export const STATUS_GLOSSARY: Record<AcceptanceStatus, GlossaryEntry> = {
  pass: { short: 'done', plain: 'This step is finished and meets its acceptance check.' },
  fail: { short: 'needs a fix', plain: 'This step ran but did not meet its acceptance check — open it to see why.' },
  deferred: { short: 'waiting on Unreal', plain: 'This step is waiting on a live Unreal run; queue it with “Run deferred gates”.' },
  pending: { short: 'held', plain: 'This step has a row, but its acceptance is held — the coach names what settles it.' },
};

/** Compose a one-line plain summary for an EntityRollup-shaped object. */
export interface PlainSummaryInput {
  done: number;
  total: number;
  deferred: number;
  /** Held rows plus never-produced steps (EntityRollup.pending). */
  pending: number;
  /** The never-produced part of `pending`. Absent → the split is unknown and `pending` is not split. */
  unproduced?: number;
  failed: number;
  highestTier: AcceptanceTier | null;
  configComplete: boolean;
}

/**
 * `drainable`: how many of the deferred steps the live Unreal run can settle (`drainableCount`). The rest wait
 * for another check (an L2 judge pass), which "Run deferred gates" never touches. Null: no verdicts are known,
 * so the split is unknown and every deferral is called Unreal's, as the rollup does.
 */
export function plainEntitySummary(s: PlainSummaryInput, drainable: number | null = null): string {
  if (s.total === 0) return 'No steps yet.';
  if (s.configComplete && s.deferred === 0) return 'All steps are done.';
  const onUnreal = Math.min(drainable ?? s.deferred, s.deferred);
  const onOther = s.deferred - onUnreal;
  if (s.configComplete) {
    const steps = (n: number) => `${n} step${n === 1 ? '' : 's'} still waiting on`;
    if (onUnreal === 0) return `Everything is set up — ${steps(onOther)} another check.`;
    return `Everything is set up — ${steps(onUnreal)} a live Unreal test${onOther > 0 ? `, ${onOther} on another check` : ''}.`;
  }
  const parts: string[] = [];
  parts.push(`${s.done} of ${s.total} done`);
  if (s.failed > 0) parts.push(`${s.failed} need${s.failed === 1 ? 's' : ''} a fix`);
  if (onUnreal > 0) parts.push(`${onUnreal} waiting on Unreal`);
  if (onOther > 0) parts.push(`${onOther} waiting on another check`);
  if (s.unproduced == null) {
    if (s.pending > 0) parts.push(`${s.pending} pending`);
  } else {
    const held = s.pending - s.unproduced;
    if (held > 0) parts.push(`${held} held for authoring`);
    if (s.unproduced > 0) parts.push(`${s.unproduced} not started`);
  }
  return parts.join(' · ') + '.';
}
