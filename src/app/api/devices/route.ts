/** `GET /api/devices`: who asks and who was let in. The owner's: at this computer, with the page token. */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { listDevices } from '@/lib/devices/devicesDb';
import { ownerHereRefusal } from '@/lib/devices/owner';
import { waitingRequests } from '@/lib/devices/requests';
import type { DeviceList } from '@/lib/devices/wire';

export const GET = withRoute(async (req: NextRequest) => {
  const refusal = ownerHereRefusal(req.headers);
  if (refusal) return apiError(refusal, 403);
  return apiSuccess<DeviceList>({ requests: waitingRequests(), devices: listDevices() });
}, 'Unable to list devices');
