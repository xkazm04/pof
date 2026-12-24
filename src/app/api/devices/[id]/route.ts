/** `DELETE /api/devices/[id]`: the owner takes a device's access back. Its next request is refused. */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { removeDevice } from '@/lib/devices/devicesDb';
import { ownerHereRefusal } from '@/lib/devices/owner';

type Ctx = { params: Promise<{ id: string }> };

export const DELETE = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const refusal = ownerHereRefusal(req.headers);
  if (refusal) return apiError(refusal, 403);
  if (!removeDevice((await ctx.params).id)) return apiError('No such device', 404);
  return apiSuccess({ removed: true });
}, 'Unable to remove the device');
