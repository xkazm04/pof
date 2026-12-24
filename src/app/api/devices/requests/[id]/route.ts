/** `POST /api/devices/requests/[id]` `{ allow }`: the owner's answer to a device that asks, once. */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { ownerHereRefusal } from '@/lib/devices/owner';
import { answerRequest } from '@/lib/devices/requests';

type Ctx = { params: Promise<{ id: string }> };

export const POST = withRoute(async (req: NextRequest, ctx: Ctx) => {
  const refusal = ownerHereRefusal(req.headers);
  if (refusal) return apiError(refusal, 403);
  const body = await readJsonObject(req);
  if (!body.ok) return body.error;
  if (typeof body.data.allow !== 'boolean') return apiError('allow must be true or false', 400);
  const r = answerRequest((await ctx.params).id, body.data.allow);
  if (!r.ok) return apiError(r.error, 409);
  return apiSuccess({ allowed: body.data.allow });
}, 'Unable to answer the device');
