import { NextRequest } from 'next/server';
import { apiSuccess, apiError, withRoute, MALFORMED_BODY_ERROR, readJsonObjectOrNull } from '@/lib/api-utils';
import { refuseCrossSite } from '@/app/api/_lib/crossSite';
import {
  getBuilds, getBuild, insertBuild, deleteBuild,
  getBuildStats, getSizeTrend, getPlatforms, getBuildScopeReport,
  type BuildRecordInput,
} from '@/lib/packaging/build-history-store';
import {
  currentVersionFor, nextVersionFor, bumpIntent, formatVersion, autoIncrementOnSuccess,
} from '@/lib/packaging/version-manager';
import { budgetsPayload, setPlatformBudget } from '@/lib/packaging/size-budgets';
import { budgetInputError } from '@/lib/packaging/size-verdict';
import { SettingsBlobCorruptError } from '@/lib/settings/settings-blob';

/** The project's version pair: current (max semver in scope) and what the next green cook takes. */
function versionPayload(projectPath: string | null) {
  const version = currentVersionFor(projectPath);
  return { version: formatVersion(version), parsed: version, nextVersion: formatVersion(nextVersionFor(projectPath)) };
}

/**
 * A numeric query param, validated before it is bound into `LIMIT ? OFFSET ?`. Absent →
 * the default; anything else must be an integer >= `min`. `Number('abc')` used to reach
 * SQLite as NaN ('datatype mismatch' → 500) and `-1` became an unbounded LIMIT.
 */
function intParam(params: URLSearchParams, name: string, fallback: number, min: number): number | string {
  const raw = params.get(name);
  if (raw === null) return fallback;
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isInteger(n) || n < min) return `${name} must be an integer >= ${min}`;
  return n;
}

const BUILD_STATUSES = ['success', 'failed', 'cancelled'];
const RECORD_NUMERIC_FIELDS = ['sizeBytes', 'durationMs', 'cookTimeMs', 'warningCount', 'errorCount'] as const;

/** The caller's error in a `record` body, or null. The row feeds the dashboard's stats. */
function recordFieldError(body: Record<string, unknown>): string | null {
  if (body.platform !== undefined && typeof body.platform !== 'string') return 'platform must be a string';
  if (body.status !== undefined && !BUILD_STATUSES.includes(body.status as string)) {
    return `status must be one of: ${BUILD_STATUSES.join(', ')}`;
  }
  for (const key of RECORD_NUMERIC_FIELDS) {
    const v = body[key];
    if (v !== undefined && v !== null && (typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
      return `${key} must be a non-negative number`;
    }
  }
  return null;
}

// `?projectPath=` scopes every read to one project (own rows + the unattributed ones
// recorded before builds carried a project). Omitting it is an UNSCOPED read of the
// unattributed rows only — it is never "every project's builds shown as yours".
export const GET = withRoute(async (request: NextRequest) => {
  const action = request.nextUrl.searchParams.get('action') ?? 'list';
  const projectPath = request.nextUrl.searchParams.get('projectPath');

  switch (action) {
    case 'list': {
      const limit = intParam(request.nextUrl.searchParams, 'limit', 100, 1);
      if (typeof limit === 'string') return apiError(limit, 400);
      const offset = intParam(request.nextUrl.searchParams, 'offset', 0, 0);
      if (typeof offset === 'string') return apiError(offset, 400);
      const builds = getBuilds(limit, offset, projectPath);
      return apiSuccess({ builds });
    }
    case 'scope':
      return apiSuccess({ scope: getBuildScopeReport(projectPath) });
    case 'dashboard': {
      // Composite "load the dashboard" payload: the four pieces the dashboard
      // used to fetch in a 4-way Promise.all, reusing the exact same store
      // functions/args so each field is byte-for-byte identical to the
      // individual actions below.
      const listLimit = intParam(request.nextUrl.searchParams, 'limit', 100, 1);
      if (typeof listLimit === 'string') return apiError(listLimit, 400);
      const trendLimit = intParam(request.nextUrl.searchParams, 'trendLimit', 30, 1);
      if (typeof trendLimit === 'string') return apiError(trendLimit, 400);
      return apiSuccess({
        builds: getBuilds(listLimit, 0, projectPath),
        stats: getBuildStats(projectPath),
        trend: getSizeTrend(undefined, trendLimit, projectPath),
        // Scoped to the same project as the rows above — one version truth per payload.
        ...versionPayload(projectPath),
        // What this scope could NOT see, so an empty dashboard reads as "another
        // project owns these builds", never as "you have never built".
        scope: getBuildScopeReport(projectPath),
        // The budgets the cook gate's [SIZE_BUDGET] verdicts are written against, and
        // whether the stored row was readable (a corrupt row is reported, not hidden).
        budgets: budgetsPayload(),
      });
    }
    case 'get': {
      const id = Number(request.nextUrl.searchParams.get('id'));
      if (!id) return apiError('id is required', 400);
      const build = getBuild(id);
      if (!build) return apiError('Build not found', 404);
      return apiSuccess({ build });
    }
    case 'stats': {
      const stats = getBuildStats(projectPath);
      return apiSuccess({ stats });
    }
    case 'trend': {
      const platform = request.nextUrl.searchParams.get('platform') ?? undefined;
      const limit = intParam(request.nextUrl.searchParams, 'limit', 30, 1);
      if (typeof limit === 'string') return apiError(limit, 400);
      const trend = getSizeTrend(platform, limit, projectPath);
      return apiSuccess({ trend });
    }
    case 'platforms': {
      const platforms = getPlatforms(projectPath);
      return apiSuccess({ platforms });
    }
    case 'version':
      return apiSuccess(versionPayload(projectPath));
    default:
      return apiError(`Unknown action: ${action}`, 400);
  }
}, 'Failed to read build history');

export const POST = withRoute(async (request: NextRequest) => {
  const denied = refuseCrossSite(request);
  if (denied) return denied;
  const body = (await readJsonObjectOrNull(request)) as (Omit<BuildRecordInput, 'projectId'> & {
    action?: string; projectPath?: unknown; type?: unknown; budgetBytes: number; growthPercent: number;
  }) | null;
  if (!body) return apiError(MALFORMED_BODY_ERROR, 400);
  const action = body.action ?? 'record';

  switch (action) {
    case 'record': {
      const invalid = recordFieldError(body);
      if (invalid) return apiError(invalid, 400);
      const input: BuildRecordInput = {
        // Explicit or nothing — a build recorded without a project stays honestly
        // unattributed rather than being assigned to whichever project is open.
        projectId: typeof body.projectPath === 'string' ? body.projectPath : null,
        platform: body.platform,
        config: body.config ?? 'Development',
        status: body.status,
        sizeBytes: body.sizeBytes ?? null,
        durationMs: body.durationMs ?? null,
        version: body.version ?? null,
        outputPath: body.outputPath ?? null,
        errorSummary: body.errorSummary ?? null,
        cookTimeMs: body.cookTimeMs ?? null,
        warningCount: body.warningCount ?? 0,
        errorCount: body.errorCount ?? 0,
        notes: body.notes ?? null,
      };

      if (!input.platform || !input.status) {
        return apiError('platform and status are required', 400);
      }

      // Auto-version on success if no explicit version provided — the recording
      // project's next version (the dashboard's `nextVersion`), never another project's.
      if (input.status === 'success' && !input.version) {
        input.version = autoIncrementOnSuccess(input.projectId);
      }

      const record = insertBuild(input);
      return apiSuccess({ build: record });
    }
    case 'bump-version': {
      const type = body.type as 'major' | 'minor' | 'patch';
      if (!['major', 'minor', 'patch'].includes(type)) {
        return apiError('type must be major, minor, or patch', 400);
      }
      // An intent for the NEXT green cook of this project, relative to its current
      // version — pressing minor twice after 0.1.2 still means 0.2.0.
      const projectPath = typeof body.projectPath === 'string' ? body.projectPath : null;
      const { current, next } = bumpIntent(projectPath, type);
      return apiSuccess({ version: formatVersion(current), parsed: current, nextVersion: formatVersion(next) });
    }
    case 'set-budget': {
      // Retunes one platform's budget. Both halves must stay on (budget > 0, growth
      // 1-100) and failOnRegression is never touched: this surface can move the gate,
      // not switch it off.
      const invalid = budgetInputError(body.platform, body.budgetBytes, body.growthPercent);
      if (invalid) return apiError(invalid, 400);
      try {
        setPlatformBudget(body.platform, { budgetBytes: body.budgetBytes, growthPercent: body.growthPercent });
      } catch (e) {
        if (e instanceof SettingsBlobCorruptError) return apiError(e.message, 409);
        throw e;
      }
      return apiSuccess({ budgets: budgetsPayload() });
    }
    default:
      return apiError(`Unknown action: ${action}`, 400);
  }
}, 'Failed to record build');

export const DELETE = withRoute(async (request: NextRequest) => {
  const denied = refuseCrossSite(request);
  if (denied) return denied;
  const id = Number(request.nextUrl.searchParams.get('id'));
  if (!id) return apiError('id is required', 400);

  const deleted = deleteBuild(id);
  if (!deleted) return apiError('Build not found', 404);
  return apiSuccess({ deleted: true });
}, 'Failed to delete build');
