/** `GET /api/games/<game>/study/<study>`: one study of the design. What it can be asked for stands in its own document. */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { STUDY } from '@/lib/studies/all';
import { isStudy, STUDIES } from '@/lib/studies/list';
import { studyWorld } from '@/lib/studies/read';
import { StudyAsk } from '@/lib/studies/world';

export async function GET(req: NextRequest, ctx: { params: Promise<{ gameId: string; study: string }> }) {
  try {
    const { gameId, study } = await ctx.params;
    if (!isStudy(study)) return apiError(`No study "${study}". There are ${STUDIES.map((s) => s.id).join(', ')}.`, 404);
    const world = studyWorld(gameId);
    if (!world.ok) return apiError(world.error.error, world.error.status);
    return apiSuccess(STUDY[study](world.data, req.nextUrl.searchParams));
  } catch (e) {
    if (e instanceof StudyAsk) return apiError(e.message, 400);
    return apiError(e instanceof Error ? e.message : 'The study could not be read', 500);
  }
}
