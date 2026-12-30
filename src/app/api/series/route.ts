import { apiFault, apiSuccess } from '@/lib/api-utils';
import { listSeries } from '@/lib/series/seriesDb';
import type { SeriesListRead } from '@/lib/series/wire';

export function GET() {
  try {
    return apiSuccess<SeriesListRead>({ series: listSeries() });
  } catch (e) {
    return apiFault(e, 'Series list failed');
  }
}
