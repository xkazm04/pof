/** `POST /api/devices/request` `{ nonce, name }`: a device asks to be let in. A question only; anyone may ask. */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { refuseCrossSite } from '@/lib/api-auth';
import { askToUse } from '@/lib/devices/requests';

export const POST = withRoute(async (req: NextRequest) => {
  const denied = refuseCrossSite(req);
  if (denied) return denied;
  const body = await readJsonObject(req);
  if (!body.ok) return body.error;
  const r = askToUse(body.data.nonce, body.data.name);
  if (!r.ok) return apiError(r.error, r.error.startsWith('nonce') ? 400 : 429);
  return apiSuccess(r.data);
}, 'Unable to ask');
