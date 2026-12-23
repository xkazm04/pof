import { apiError } from '@/lib/api-utils';
import type { Result } from '@/types/result';

/**
 * Why a sweep's scope must be refused, or null. `parseSweepFilter` keeps only non-empty strings, so
 * a scope id that was SENT but is not one (`42`, `""`) would widen the sweep to the whole catalog, or
 * to every catalog. `null`/absent is "not sent". Used by the sweeps, settle, the lifecycle route and
 * the artifact reads, where a widened answer shows other entities' work as this one's. Pure.
 */
export function sweepScopeProblem(input: URLSearchParams | Record<string, unknown>): string | null {
  const read = (k: string): unknown => (input instanceof URLSearchParams ? input.get(k) : input[k]);
  const bad = ['catalogId', 'entityId'].filter((k) => {
    const v = read(k);
    return v !== undefined && v !== null && (typeof v !== 'string' || !v);
  });
  return bad.length ? `scope id(s) ${bad.join(', ')} must be a non-empty string when given: refused, so the request does not cover more than it named` : null;
}

/**
 * Read the body of a disk-truth sweep POST (bind-icons, verify-static, verify-packaging,
 * drain-python). Their scope is `{ catalogId?, entityId? }` and an ABSENT scope means
 * "every catalog", so the parse decides how wide the write is.
 *
 * They used to read `req.json().catch(() => ({}))`: a truncated or malformed single-entity
 * body became `{}` and the sweep re-graded and rewrote EVERY catalog's artifacts. The drain
 * route closed the same hole (`/api/pipeline-artifacts/drain`); this is its parity:
 *   - an empty body is the explicit global sweep → `{}`
 *   - unparseable JSON, or JSON that is not an object → a 400, and nothing runs
 *   - a scope id that was sent but does not parse → a 400 (`sweepScopeProblem`).
 */
export async function readSweepBody(req: Request): Promise<Result<Record<string, unknown>, ReturnType<typeof apiError>>> {
  const text = await req.text();
  if (!text.trim()) return { ok: true, data: {} };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: apiError('sweep body is not valid JSON — refusing rather than widening to every catalog', 400) };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: apiError('sweep body must be a JSON object', 400) };
  }
  const data = parsed as Record<string, unknown>;
  const problem = sweepScopeProblem(data);
  if (problem) return { ok: false, error: apiError(problem, 400) };
  return { ok: true, data };
}
