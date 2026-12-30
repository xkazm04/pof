import { z } from 'zod';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { RecordId } from '@/lib/game-status/recordShape';
import { CANON_KINDS } from '@/lib/series/wire';
import { CARRY_STATES } from '@/lib/series/carry';
import { getSeries, getSeriesDb } from '@/lib/series/seriesDb';
import { readCanon } from '@/lib/series/seriesRead';
import { PartGameId, SeriesId } from '@/lib/series/seriesShape';

const Query = z.object({
  part: PartGameId.optional(),
  state: z.enum(CARRY_STATES).optional(),
  kind: z.enum(CANON_KINDS).optional(),
  entry: RecordId.optional(),
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative()).optional(),
});

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!SeriesId.safeParse(id).success) return apiError('Unknown series', 404);
    const query = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!query.success) return apiError('Invalid part, state, kind, entry or offset', 400);
    const db = getSeriesDb();
    const series = getSeries(db, id);
    if (!series) return apiError('Unknown series', 404);
    if (query.data.part && !series.parts.some(({ game }) => game === query.data.part)) return apiError('Unknown part', 404);
    return apiSuccess(readCanon(db, series, query.data));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Canon read failed', 500);
  }
}
