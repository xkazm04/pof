import { apiError, apiFault, apiSuccess } from '@/lib/api-utils';
import { getSeries, getSeriesDb } from '@/lib/series/seriesDb';
import { readSeries } from '@/lib/series/seriesRead';
import { SeriesId } from '@/lib/series/seriesShape';

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!SeriesId.safeParse(id).success) return apiError('Unknown series', 404);
    const db = getSeriesDb();
    const series = getSeries(db, id);
    return series ? apiSuccess(readSeries(db, series)) : apiError('Unknown series', 404);
  } catch (e) {
    return apiFault(e, 'Series read failed');
  }
}
