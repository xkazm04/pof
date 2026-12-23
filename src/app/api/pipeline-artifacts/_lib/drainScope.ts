import type { DrainFilter } from '@/lib/test-gate-runner';

/** The keys that NARROW a drain (the `DrainFilter` fields). */
export const DRAIN_SCOPE_KEYS: readonly (keyof DrainFilter)[] = ['tier', 'catalogId', 'entityId', 'entityIds'];

/**
 * The scope keys the caller SENT but that did not parse (`entityId: 42`, `""`, `tier: "l3"`,
 * `entityIds: []`). `parseDrainFilter` drops them, so the request would cover MORE than it named:
 * every route that scopes by a drain filter (drain, worker, settle-test, evidence) refuses instead.
 * `null`/absent is "not sent". Pure.
 */
export function unparsedScopeKeys(get: (k: keyof DrainFilter) => unknown, filter: DrainFilter): string[] {
  return DRAIN_SCOPE_KEYS.filter((k) => get(k) !== undefined && get(k) !== null && filter[k] === undefined);
}
