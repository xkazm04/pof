/**
 * The check registry: every check a framework rule may name. A rule's `check` that is not here
 * makes its pack unloadable, and a proposal that names one is refused, so adding a check is the
 * only way to make a new kind of rule provable.
 */
import { editorialTellsCheck } from './editorialTells.ts';
import { fingerprintUniqueCheck } from './fingerprintUnique.ts';
import type { KnowhowCheck } from './types.ts';

const CHECKS: readonly KnowhowCheck[] = [editorialTellsCheck, fingerprintUniqueCheck];

const BY_ID = new Map(CHECKS.map((c) => [c.id, c]));

export function getCheck(id: string): KnowhowCheck | undefined {
  return BY_ID.get(id);
}

/** Every registered check, in registration order. */
export function listChecks(): readonly KnowhowCheck[] {
  return CHECKS;
}
