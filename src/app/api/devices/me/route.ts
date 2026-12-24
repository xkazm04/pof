/** `GET /api/devices/me`: whether this page's answers are accepted. It grants nothing, so anyone may ask. */
import type { NextRequest } from 'next/server';
import { apiSuccess, withRoute } from '@/lib/api-utils';
import { isThisComputer } from '@/lib/devices/peer';
import type { DeviceMe } from '@/lib/devices/wire';
import { isBrowserFetch } from '@/lib/voice/gate';

export const GET = withRoute(async (req: NextRequest) =>
  apiSuccess<DeviceMe>({ here: isThisComputer(req.headers), canAct: isBrowserFetch(req.headers) }), 'Unable to read this device');
