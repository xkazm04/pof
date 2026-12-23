import { NextRequest } from 'next/server';
import { apiError, respondFromResult, withRoute } from '@/lib/api-utils';
import { getService } from '@/lib/blender-mcp/service';
import { mapResult } from '@/types/result';
import { isAssetSource, SOURCE_REFUSAL_ERROR } from '@/app/api/blender-mcp/_lib/provider';

// GET /api/blender-mcp/assets?source=polyhaven|sketchfab&query=...&category=...
export const GET = withRoute(async (req: NextRequest) => {
  const { searchParams } = new URL(req.url);
  // Absent means Poly Haven, as it always did; a name that is not a source is refused, as on download.
  const source = searchParams.get('source') ?? 'polyhaven';
  if (!isAssetSource(source)) return apiError(SOURCE_REFUSAL_ERROR, 400);
  const query = searchParams.get('query') ?? '';
  const category = searchParams.get('category') ?? undefined;

  const svc = getService();
  const result =
    source === 'sketchfab'
      ? await svc.searchSketchfab(query)
      : await svc.searchPolyHaven(query, category);

  return respondFromResult(mapResult(result, (assets) => ({ assets })));
}, 'Blender asset search failed');
