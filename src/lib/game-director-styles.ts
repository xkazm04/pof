import { AlertOctagon, AlertTriangle, Info, ArrowDown, CheckCircle2, Activity, ShieldCheck, BellOff, EyeOff, Clock, SearchX, type LucideIcon } from 'lucide-react';
import type { FindingSeverity, FindingCategory, TriageStatus, SessionSource } from '@/types/game-director';
import { STATUS_SUCCESS, STATUS_WARNING, STATUS_ERROR, STATUS_INFO, STATUS_BLOCKER, ACCENT_PURPLE } from '@/lib/chart-colors';

/** Shared shape for severity, session status, and regression status tokens. */
export interface SemanticToken {
  icon: LucideIcon;
  color: string;
  label: string;
}

// Each severity carries a DISTINCT icon — never color alone — so the level is
// legible to colorblind users (WCAG 1.4.1). `medium` (Info, amber) and `low`
// (ArrowDown, blue) previously shared the Info icon and differed only by hue.
export const SEVERITY_TOKENS: Record<FindingSeverity, SemanticToken> = {
  critical: { icon: AlertOctagon, color: STATUS_ERROR, label: 'Critical' },
  high: { icon: AlertTriangle, color: STATUS_BLOCKER, label: 'High' },
  medium: { icon: Info, color: STATUS_WARNING, label: 'Medium' },
  low: { icon: ArrowDown, color: STATUS_INFO, label: 'Low' },
  positive: { icon: CheckCircle2, color: STATUS_SUCCESS, label: 'Positive' },
};

/** Display order for severity, most → least urgent (legends, breakdowns). */
export const SEVERITY_ORDER: FindingSeverity[] = ['critical', 'high', 'medium', 'low', 'positive'];

/**
 * Plain-language, one-line explanation of each severity for the dismissible
 * severity legend — lets non-technical users grasp finding levels without
 * guessing from color or icon alone.
 */
export const SEVERITY_DESCRIPTIONS: Record<FindingSeverity, string> = {
  critical: 'Game-breaking — crashes or blocks play',
  high: 'Major problem that hurts the experience',
  medium: 'Noticeable issue worth fixing soon',
  low: 'Minor polish or an edge case',
  positive: 'Something that works well',
};

export const TRIAGE_TOKENS: Record<TriageStatus, SemanticToken> = {
  active: { icon: Activity, color: 'var(--text-muted)', label: 'Active' },
  confirmed: { icon: ShieldCheck, color: STATUS_BLOCKER, label: 'Confirmed' },
  'false-positive': { icon: BellOff, color: STATUS_INFO, label: 'False positive' },
  ignore: { icon: EyeOff, color: 'var(--text-muted)', label: 'Ignored' },
  snooze: { icon: Clock, color: ACCENT_PURPLE, label: 'Snoozed' },
  // Its own icon and its own hue: an unreproducible finding is still open, and
  // reading it as a dismissal is the exact confusion the state exists to prevent.
  unreproducible: { icon: SearchX, color: STATUS_WARNING, label: 'Unreproducible' },
};

// Confidence readings live in `@/types/game-director` (pure, no UI deps) so
// server modules can resolve them without pulling lucide-react in. Re-exported
// here because every UI surface already reaches for this module.
export {
  resolveConfidence, confidenceLabel, confidenceTitle, type ConfidenceReading,
} from '@/types/game-director';

// ─── Provenance ──────────────────────────────────────────────────────────────

/**
 * Resolve a session's provenance. An **absent** `source` resolves to
 * `'simulated'`, never `'external'`: every row written before the column existed
 * came from the simulator, and an object that does not claim measurement has not
 * measured anything. Read provenance through this function, never off the field,
 * so the safe default is applied in exactly one place.
 */
export function resolveSessionSource(
  session: { source?: SessionSource } | null | undefined,
): SessionSource {
  return session?.source === 'external' ? 'external' : 'simulated';
}

/** One-line explanation of what each provenance means, in plain language. */
export const SOURCE_DESCRIPTIONS: Record<SessionSource, string> = {
  simulated:
    'Dev fixture — no build was launched and nothing was measured. Findings are authored templates and the score is arithmetic over them.',
  external:
    'Written by a real playtest harness through the Game Director writer API.',
};

export const CATEGORY_LABELS: Record<FindingCategory, string> = {
  'visual-glitch': 'Visual Glitch',
  'animation-issue': 'Animation',
  'gameplay-feel': 'Gameplay Feel',
  'ux-problem': 'UX Problem',
  'performance': 'Performance',
  'crash-bug': 'Crash/Bug',
  'level-pacing': 'Level Pacing',
  'audio-issue': 'Audio',
  'save-load': 'Save/Load',
  'ai-behavior': 'AI Behavior',
  'positive-feedback': 'Positive',
};
