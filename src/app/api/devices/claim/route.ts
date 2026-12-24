/**
 * `POST /api/devices/claim` `{ nonce }`: the asking device reads the owner's answer. After an Allow the credential is
 * minted here and leaves once, as a cookie the page's scripts cannot read. A POST so the nonce is in no address log.
 */
import type { NextRequest } from 'next/server';
import { apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { refuseCrossSite } from '@/lib/api-auth';
import { deviceCookie } from '@/lib/devices/access';
import { addDevice } from '@/lib/devices/devicesDb';
import { claimRequest } from '@/lib/devices/requests';
import type { DeviceClaim } from '@/lib/devices/wire';

export const POST = withRoute(async (req: NextRequest) => {
  const denied = refuseCrossSite(req);
  if (denied) return denied;
  const body = await readJsonObject(req);
  if (!body.ok) return body.error;
  const claim = claimRequest(body.data.nonce);
  const res = apiSuccess<DeviceClaim>({ state: claim.state });
  res.headers.set('Cache-Control', 'no-store');
  if (claim.state !== 'allowed') return res;
  const { secret } = addDevice(claim.name ?? '');
  const https = req.headers.get('origin')?.startsWith('https:') || req.headers.get('x-forwarded-proto') === 'https';
  res.headers.append('Set-Cookie', deviceCookie(secret, !!https));
  return res;
}, 'Unable to read the answer');
