import { apiError, apiSuccess } from '@/lib/api-utils';
import { listSeries } from '@/lib/series/seriesDb';
import type { SeriesListRead } from '@/lib/series/wire';

export function GET() {
  try {
    return apiSuccess<SeriesListRead>({ series: listSeries() });
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Series list failed', 500);
  }
}
