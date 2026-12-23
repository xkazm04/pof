/**
 * The determinism axis both vision arenas report, split out so a test can drive it (each arena
 * runs its main on import). Importing this module has no side effect.
 */

export interface Determinism {
  /** `unmeasured`: fewer than two calls answered, so nothing was compared. */
  state: 'stable' | 'drift' | 'unmeasured';
  answered: number;
  variants: string[];
}

/** Compare the repeats of one item. A call that failed or did not parse is `null`: it is not an answer. */
export function determinismOf(signatures: readonly (string | null)[]): Determinism {
  const answers = signatures.filter((s): s is string => s !== null);
  const variants = [...new Set(answers)];
  const state = answers.length < 2 ? 'unmeasured' : variants.length === 1 ? 'stable' : 'drift';
  return { state, answered: answers.length, variants };
}

/** The `--repeats` value, or null for anything that would run no call at all. */
export function parseRepeats(text: string): number | null {
  const n = Number(text);
  return text.trim() !== '' && Number.isInteger(n) && n >= 1 ? n : null;
}
