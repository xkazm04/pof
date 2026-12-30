import { apiError, apiSuccess } from '@/lib/api-utils';
import { getSeries, getSeriesDb } from '@/lib/series/seriesDb';
import { SeriesId } from '@/lib/series/seriesShape';
import { driftOf } from '@/lib/series/takeOver';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!SeriesId.safeParse(id).success) return apiError('Unknown series', 404);
    const db = getSeriesDb();
    const series = getSeries(db, id);
    if (!series) return apiError('Unknown series', 404);
    return apiSuccess(driftOf(series.parts.map(({ game }) => game), db));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Drift read failed', 500);
  }
}
