/**
 * The number rules of a harness start, shared by `POST /api/harness` and the `run-harness` CLI so a
 * value one surface refuses can not slip through the other.
 */

export interface NumberRule {
  integer: boolean;
  max?: number;
}

export const START_NUMBER_RULES = {
  maxIterations: { integer: true },
  targetPassRate: { integer: false, max: 100 },
  sessionTimeoutMs: { integer: false },
  budgetUsd: { integer: false },
  maxConcurrent: { integer: true },
  areaPassThreshold: { integer: false, max: 100 },
} as const satisfies Record<string, NumberRule>;

/** Why `value` can not be used for `name`, or null when it can. */
export function numberFieldError(name: string, value: unknown, { integer, max }: NumberRule): string | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0 && (!integer || Number.isInteger(value)) && (max == null || value <= max)) return null;
  return `${name} must be a positive ${integer ? 'integer' : 'number'}${max != null ? ` of at most ${max}` : ''}`;
}
