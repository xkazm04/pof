import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { statusGateRefusal } from '@/lib/game-status/gate';
import type { WriteResult } from '@/lib/game-status/writes';
import { setSeriesRules } from '@/lib/series/seriesRules';
import { SeriesId } from '@/lib/series/seriesShape';
import { acceptCanon, carry, declineCanon, proposeCanon, removeCanon, setCanon, setSeries } from '@/lib/series/seriesWrites';

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { id } = await ctx.params;
    if (!SeriesId.safeParse(id).success) return apiError('Invalid series id', 400);
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object' || Array.isArray(body)) return apiError('body must be a JSON object', 400);
    const { op, owner, ...input } = body;
    if (owner !== undefined && typeof owner !== 'boolean') return apiError('owner must be a boolean', 400);
    if ((op === 'acceptCanon' || op === 'declineCanon') && !owner) {
      return apiError('Only the owner can decide a canon proposal.', 403);
    }
    if (owner) {
      const refusal = statusGateRefusal(req.headers);
      if (refusal) return apiError(refusal, 403);
    }
    const opts = { owner };
    let result: WriteResult<unknown>;
    switch (op) {
      case 'setSeries': result = setSeries(id, input, opts); break;
      case 'setCanon': result = setCanon(id, input, opts); break;
      case 'proposeCanon': result = proposeCanon(id, input, opts); break;
      case 'acceptCanon': result = acceptCanon(id, input, opts); break;
      case 'declineCanon': result = declineCanon(id, input, opts); break;
      case 'removeCanon': result = removeCanon(id, input, opts); break;
      case 'carry': result = carry(id, input, opts); break;
      case 'setSeriesRules': result = setSeriesRules(id, input); break;
      default: return apiError('Unknown series write operation', 400);
    }
    return result.ok ? apiSuccess(result.data) : apiError(result.error, result.status);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'Series write failed', 500);
  }
}
