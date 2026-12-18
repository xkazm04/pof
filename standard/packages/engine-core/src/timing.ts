/**
 * Timing grades. A press is graded by its own frame (stamped by the input layer from the event's
 * timestamp) against the impact frame: |delta| <= perfect is `perfect`, |delta| <= clean is
 * `clean`, anything else `miss`. Assist widens ONLY the clean half-width; perfect never moves.
 */
import type { BattleRules, Timing } from './content.ts';
import type { Grade } from './state.ts';

/** The clean half-width in force. Assist scales it (never below the unassisted width). */
export function cleanHalfWidth(win: Timing['window'], assist: boolean, assistCleanScale: number): number {
  if (!assist) return win.clean;
  return Math.max(win.clean, Math.round(win.clean * assistCleanScale));
}

export function gradeDelta(delta: number, perfect: number, clean: number): Grade {
  const d = Math.abs(delta);
  if (d <= perfect) return 'perfect';
  if (d <= clean) return 'clean';
  return 'miss';
}

/** Grade a press frame against an impact frame under a skill's window. */
export function gradePress(
  pressFrame: number,
  impactFrame: number,
  win: Timing['window'],
  assist = false,
  assistCleanScale = 2,
): Grade {
  return gradeDelta(pressFrame - impactFrame, win.perfect, cleanHalfWidth(win, assist, assistCleanScale));
}

/** The damage multiplier a grade gives under the battle's rules. */
export function gradeMultiplier(rules: BattleRules, kind: Timing['kind'], grade: Grade): number {
  return rules.timing[kind][grade];
}
