import { NextRequest } from 'next/server';
import { apiSuccess, apiError } from '@/lib/api-utils';
import { refuseCrossSite } from '@/app/api/_lib/crossSite';
import { checkLocalPath } from '@/app/api/filesystem/_lib/pathGuard';
import { readJsonObject, MALFORMED_BODY_ERROR } from '@/app/api/blender-mcp/_lib/body';
import { parseUE5AbilitySystem } from '@/lib/ue5-source-parser';

export async function POST(request: NextRequest) {
  const crossSite = refuseCrossSite(request);
  if (crossSite) return crossSite;
  try {
    const body = await readJsonObject(request);
    if (!body) return apiError(MALFORMED_BODY_ERROR, 400);
    const { projectPath } = body;

    if (!projectPath || typeof projectPath !== 'string') {
      return apiError('projectPath is required', 400);
    }

    // A folder on this computer, with no traversal: another computer's share is refused unread.
    const root = checkLocalPath(projectPath, 'projectPath');
    if (!root.ok || projectPath.split(/[\\/]/).includes('..')) {
      return apiError(root.ok ? 'projectPath must be an absolute path with no traversal (..)' : root.error, 400);
    }

    const data = await parseUE5AbilitySystem(root.data);
    return apiSuccess(data);
  } catch (error) {
    return apiError(
      error instanceof Error ? error.message : 'Failed to parse UE5 source files'
    );
  }
}
