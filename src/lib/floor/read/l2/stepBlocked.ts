/**
 * Server-only: steps whose own result says that they are not finished. The automatic check of a step reads its shape,
 * so a step passes with "BLOCKING: none of the tracks can be evaluated" or "status: not run" written inside it. Such a
 * step is Partial with that as its reason, in the room and on the page alike (`gradedStep` in `stepGrade.ts`).
 *
 * Three signs count, and nothing vaguer: a check of the step marked BLOCKED, BLOCKING or UNMET; a status field that says
 * not run, not verified or specified but not built; and a sentence saying that its test has not been run.
 */
import { getDb } from '@/lib/db';
import { jsonOf } from '@/lib/floor/door';
import { storeRead } from '../storeRead';
import { obj } from './catalog';

const MARKED = /\b(?:BLOCKING|BLOCKED|UNMET)\b/;
const STATUS_KEY = /^(?:status|state|lastResult|authoringState)$/;
const NOT_RUN = /^not run\b/i, NOT_VERIFIED = /^(?:not verified|unverified)\b/i, NOT_BUILT = /^specified\b.{0,12}\bnot (?:yet )?(?:built|authored)\b/i;
const TEST_NOT_RUN = /\b(?:tests?|runner|gate|\w+Test)\b[^.;]{0,60}\b(?:has|have) (?:not|never) (?:been )?(?:run|evaluated)\b/i;
/** Wiring notes, prompts and briefs talk about blocking as a subject. */
const SKIP = /^(?:_.*|produceDirection|genHistory|wiringContract|provenance|brief|guarantee|implementationStatus)$/;

/** "BLOCKING: ... none of the tracks can be evaluated until a head rig exists": the plain clause that says why. */
const whyBlocked = (t: string): string | undefined => t.split(/\bBLOCKING:/)[1]?.replace(/\s*\([^)]*\)/g, '').split(/\s\u2014\s|[;:.](?=\s|$)/).map((x) => x.trim())
  .find((x) => /\b(?:until|cannot|can not)\b/.test(x) && !/\w_\w|[a-z][A-Z]|[/\\]/.test(x));

const RAN = 'Its own test has not been run yet.';

function reasonIn(v: unknown, key: string, inChecks: boolean): string | undefined {
  if (typeof v === 'string') {
    if (inChecks && MARKED.test(v)) { const why = whyBlocked(v); return why ? `One of its own checks is blocked: ${why}.` : 'One of its own checks is blocked, so it cannot be judged yet.'; }
    if (TEST_NOT_RUN.test(v) || (STATUS_KEY.test(key) && NOT_RUN.test(v))) return RAN;
    if (STATUS_KEY.test(key) && NOT_VERIFIED.test(v)) return 'It says itself that nothing in it has been verified yet.';
    return STATUS_KEY.test(key) && NOT_BUILT.test(v) ? 'It is specified, but part of it is not built yet.' : undefined;
  }
  const entries: [string, unknown][] = Array.isArray(v) ? v.map((x) => [key, x]) : Object.entries(obj(v) ?? {}).filter(([k]) => !SKIP.test(k));
  for (const [k, x] of entries) {
    const r = reasonIn(x, k, inChecks || /checks?$/i.test(k));
    if (r) return r;
  }
  return undefined;
}

/** Why a step's own result says that it is not finished, in one plain sentence. */
export const blockedBy = (data: unknown): string | undefined => reasonIn(data, '', false);

/** A net for the signs above: every sentence they accept must match one of these, or its row is never read. */
const LIKE = ['%BLOCK%', '%UNMET%', '%not run%', '%never run%', '%not evaluated%', '%never evaluated%', '%not been %', '%never been %', '%has not %', '%nverified%', '%not verified%', '%pecified%not%', '%PECIFIED%not%'];

/** The blocked steps of one catalog, by record and step. Only rows that could match are read in full. */
export function blockedSteps(catalogId: string, entityId?: string): (entityId: string, step: string) => string | undefined {
  const out = new Map<string, string>();
  storeRead(`the step results of ${catalogId}`, undefined, () => {
    const rows = getDb().prepare(`SELECT entity_id, step, data FROM pipeline_artifacts WHERE status = 'pass' AND catalog_id = ?${entityId ? ' AND entity_id = ?' : ''} AND (${LIKE.map(() => 'data LIKE ?').join(' OR ')})`)
      .all(...(entityId ? [catalogId, entityId] : [catalogId]), ...LIKE) as { entity_id: string; step: string; data: string }[];
    for (const r of rows) {
      const data = jsonOf(r.data);
      const why = data.ok ? blockedBy(data.data) : undefined;
      if (why) out.set(`${r.entity_id}\u0000${r.step}`, why);
    }
  });
  return (entity, step) => out.get(`${entity}\u0000${step}`);
}
