/**
 * Recover the UE test name a deferred L3 artifact embedded in its reason. The
 * reason contract (prefix + builder + parser) lives once in `@/types/observation`
 * so `acceptance/deferred.ts` (the writer) and this reader can never drift.
 */
import { parseRuntimeDeferredTestName } from '@/types/observation';

/** Rows drained before `applyVerdict` kept the name hold only the runner's `<test>: <why it is still deferred>`. */
const NAME_BEFORE_DETAIL = /^([^:]+): (?:no test matched the requested name|test matched but did not run|absent from report|no automation test registered|ambiguous test match|no report and no abslog|abslog\(scoped\): |not reached - |the editor crashed |the watchdog killed )/;

/** The name goes into the editor's `-ExecCmds`, where `;`, `,`, `+` and quotes start something else. */
const SAFE_TEST_NAME = /^[\p{L}\p{N}_. ()-]+$/u;

export function parseTestName(reason?: string): string | null {
  const name = parseRuntimeDeferredTestName(reason) ?? reason?.match(NAME_BEFORE_DETAIL)?.[1].trim() ?? null;
  return name !== null && SAFE_TEST_NAME.test(name) ? name : null;
}
