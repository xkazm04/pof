import { NextRequest } from 'next/server';
import fs from 'fs';
import path from 'path';
import { MODULE_FEATURE_DEFINITIONS } from '@/lib/feature-definitions';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { checkLocalPath } from '@/app/api/filesystem/_lib/pathGuard';
import type { SubModuleId } from '@/types/modules';

/**
 * GET /api/feature-matrix/progress?moduleId=X&projectPath=Y
 *
 * Returns how many features have been written to the partial JSON file
 * on disk during an in-progress CLI review scan.
 */
export async function GET(request: NextRequest) {
  try {
    const moduleId = request.nextUrl.searchParams.get('moduleId');
    const projectPath = request.nextUrl.searchParams.get('projectPath');

    if (!moduleId || !projectPath) {
      return apiError('moduleId and projectPath required', 400);
    }
    // A path on another computer would be opened with the owner's sign-in: refuse it unread.
    const root = checkLocalPath(projectPath, 'projectPath');
    if (!root.ok) return apiError(root.error, 400);

    // hasOwn: a name every object inherits (`constructor`) is not a module.
    const defs = Object.hasOwn(MODULE_FEATURE_DEFINITIONS, moduleId) ? MODULE_FEATURE_DEFINITIONS[moduleId as SubModuleId] ?? [] : [];
    const total = defs.length;

    if (total === 0) {
      return apiSuccess({ scanned: 0, total: 0 });
    }

    const filePath = path.join(root.data, '.pof', 'matrix', `${moduleId}.json`);

    if (!fs.existsSync(filePath)) {
      return apiSuccess({ scanned: 0, total });
    }

    // Read the file — it may be partially written by the CLI
    let scanned = 0;
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed.features && Array.isArray(parsed.features)) {
        scanned = parsed.features.length;
      }
    } catch {
      // File may be partially written / invalid JSON — try to count feature entries
      // A read that fails HERE is a real failure (EISDIR, EACCES), not a partial file:
      // it propagates to the outer catch and answers an error, never a fabricated 0.
      const raw = fs.readFileSync(filePath, 'utf-8');
      // Count occurrences of "featureName" keys as a rough progress indicator
      const matches = raw.match(/"featureName"\s*:/g);
      scanned = matches ? matches.length : 0;
    }

    return apiSuccess({ scanned, total });
  } catch (error) {
    console.error('Feature matrix progress error:', error);
    // `total: 0` already means "this module has no definitions", so a failed read must
    // not wear it: say it failed (the review poll ignores a non-ok response).
    return apiError(error instanceof Error ? error.message : 'Feature matrix progress read failed', 500);
  }
}
