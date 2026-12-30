import { z } from 'zod';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { RecordId } from '@/lib/game-status/recordShape';
import { CANON_KINDS, type TimelineItem, type TimelineRead } from '@/lib/series/wire';
import { CARRY_STATES } from '@/lib/series/carry';
import { getSeries, getSeriesDb, listCanon, listStands } from '@/lib/series/seriesDb';
import { readCanon, readSeriesCarry } from '@/lib/series/seriesRead';
import { PartGameId, SeriesId } from '@/lib/series/seriesShape';

const Query = z.object({
  part: PartGameId.optional(),
  state: z.enum(CARRY_STATES).optional(),
  kind: z.enum(CANON_KINDS).optional(),
  entry: RecordId.optional(),
  view: z.literal('timeline').optional(),
  offset: z.string().regex(/^\d+$/).transform(Number).pipe(z.int().nonnegative()).optional(),
});

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    if (!SeriesId.safeParse(id).success) return apiError('Unknown series', 404);
    const query = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
    if (!query.success) return apiError('Invalid part, state, kind, entry, offset or view', 400);
    const db = getSeriesDb();
    const series = getSeries(db, id);
    if (!series) return apiError('Unknown series', 404);
    if (query.data.part && !series.parts.some(({ game }) => game === query.data.part)) return apiError('Unknown part', 404);
    if (query.data.view === 'timeline') {
      const { offset = 0 } = query.data;
      const events = listCanon(db, id).filter(({ kind }) => kind === 'event');
      const { parts } = readSeriesCarry(db, series, events, listStands(db, id, events.map(({ id }) => id)));
      const current = new Map<string, string>();
      const items: TimelineItem[] = [];
      for (const [index, { game, entries }] of parts.entries()) {
        const changes = new Map(entries.filter(({ state }) => state === 'changed').map((carry) => [carry.entry, carry]));
        for (const event of events) {
          if (event.since === game) items.push({ event, game });
          const carry = changes.get(event.id);
          if (!carry) continue;
          const before = current.get(event.id) ?? event.says;
          items.push({ event, game, change: { before, says: carry.says, why: carry.stand?.why } });
          if (series.parts[index].place === 'main' || carry.stand?.gives) current.set(event.id, carry.says);
        }
      }
      const end = offset + 100;
      return apiSuccess<TimelineRead>({ items: items.slice(offset, end), total: items.length, nextOffset: end < items.length ? end : null });
    }
    return apiSuccess(readCanon(db, series, query.data));
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Canon read failed', 500);
  }
}
