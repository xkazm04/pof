import { assessAutosave } from '@/lib/games/gtai-quest/autosaveGuard';
import { assessEconomy } from '@/lib/games/gtai-quest/economyGuard';
import { assessLines, type LineIndex } from '@/lib/games/gtai-quest/lineGuard';
import { assessStory, type StoryIndex } from '@/lib/games/gtai-quest/storyGuard';
import { assessUniqueness } from '@/lib/games/gtai-quest/uniqueness';
import { assessVocabulary } from '@/lib/games/gtai-quest/vocabGuard';
import { NON_OVERRIDABLE_GUARDS } from '@/lib/games/gtai-quest/types';
import type {
  GuardId,
  GuardOverride,
  GuardVerdict,
  QuestDesign,
  QuestGuardContext,
  QuestVerdict,
} from '@/lib/games/gtai-quest/types';

/** One guard's verdict. A design it can not even read (a council seat left a part out) is red with the reason, not a throw that loses every other verdict. */
function judged(guard: GuardId, run: () => GuardVerdict): GuardVerdict {
  try { return run(); } catch (e) {
    return { guard, state: 'red', basis: 'the design could not be read', findings: [{ code: 'DESIGN_UNREADABLE', severity: 'error', message: `the design is missing a part this guard reads: ${e instanceof Error ? e.message : String(e)}` }] };
  }
}

/** What a caller that assesses a whole ledger shares between quests. All optional: without it each guard builds its own. */
export interface AssessShared {
  lines?: () => LineIndex;
  story?: StoryIndex;
  /** Answer a guard's verdict from an earlier run, or run it. */
  kept?: (guard: GuardId, run: () => GuardVerdict) => GuardVerdict;
}

/**
 * Run every guard on one quest design (a council path or a package). Pure: the caller loads the context.
 * A red guard blocks unless an override for it exists (the vocabulary guard cannot be waived:
 * the runtime refuses the package at load whatever the owner says; the save engine reads autosave points as
 * written, so that guard is final too). `designedAt` is a package's `provenance.fusedAt`: packages fused before
 * the autosave field was required are warned, not failed. `unmeasured` never blocks and never passes —
 * the pipeline's acceptance treats it as "not yet".
 */
export function assessQuest(
  subject: string,
  design: QuestDesign,
  ctx: QuestGuardContext,
  overrides: readonly GuardOverride[] = [],
  selfId?: string,
  designedAt?: string,
  shared: AssessShared = {},
): QuestVerdict {
  const kept = shared.kept ?? ((_guard: GuardId, run: () => GuardVerdict) => run());
  const guard = (id: GuardId, run: () => GuardVerdict) => kept(id, () => judged(id, run));
  const guards: GuardVerdict[] = [
    guard('story', () => assessStory(subject, design, ctx, shared.story)),
    guard('economy', () => assessEconomy(design, ctx)),
    guard('lines', () => assessLines(design, ctx, shared.lines?.())),
    guard('uniqueness', () => assessUniqueness(design, ctx, selfId)),
    guard('vocabulary', () => assessVocabulary(design, ctx, selfId ?? subject)),
    guard('autosave', () => assessAutosave(design, designedAt)),
  ];
  const overridden = new Set<GuardId>(overrides.filter((o) => o.reason.trim().length > 0 && !NON_OVERRIDABLE_GUARDS.includes(o.guard)).map((o) => o.guard));
  const blockedBy = guards.filter((g) => g.state === 'red' && !overridden.has(g.guard)).map((g) => g.guard);
  return { subject, guards, blockedBy, blocked: blockedBy.length > 0 };
}

/** A verdict's state from its findings: red iff any error. */
export function stateOf(findings: readonly { severity: string }[]): 'green' | 'red' {
  return findings.some((f) => f.severity === 'error') ? 'red' : 'green';
}
