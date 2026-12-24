/**
 * `/api/copies` - the safe copies of the database (`docs/architecture/state-and-persistence.md`, "Safe copies").
 * Works when the database cannot be opened.
 *
 *  - `GET`  -> `CopiesStatus`: the database's health, the copies, a waiting restore.
 *  - `POST` -> makes a copy now. Operator-guarded like every write.
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { isThisComputer } from '@/lib/devices/peer';
import { copiesStatus, copyNow } from '@/lib/copies/service';
import type { CopiesStatus } from '@/lib/copies/types';

export const GET = withRoute(async (req: NextRequest) => apiSuccess<CopiesStatus>(copiesStatus(isThisComputer(req.headers))), 'Unable to read the copies');

export const POST = withRoute(async (req: NextRequest) => {
  const denied = requireOperator(req);
  if (denied) return denied;
  const r = await copyNow();
  return r.ok ? apiSuccess(r.data) : apiError(r.error, 500);
}, 'Unable to make a copy');
