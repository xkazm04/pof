import { timingSafeEqual } from 'node:crypto';
import { apiError } from '@/lib/api-utils';
import { awayButApproved } from '@/lib/devices/access';
import { unknownHostReason } from '@/lib/devices/hostName';
import { isThisComputer } from '@/lib/devices/peer';
import { DEVICE_LOOK_ONLY } from '@/lib/devices/wire';
import { STATUS_GATE_HEADER } from '@/lib/game-status/gateHeader';
import { verifyGateToken } from '@/lib/voice/gate';
import { VOICE_GATE_HEADER } from '@/lib/voice/gateHeader';

export { unknownHostReason };

/** Minimal shape this guard needs — satisfied by both NextRequest and the Web `Request`. */
type HeaderBearing = { headers: { get(name: string): string | null } };
type Refusal = ReturnType<typeof apiError> | null;

/**
 * Guard of every route that writes: decisions, reports, casting and takes, art verdicts, rounds, thoughts. They write
 * the source-of-record SQLite, spend money at a voice provider or start an agent. The network is open, so who calls is
 * told by the connection and by approval (`docs/architecture/devices.md`), never by what the caller says it is.
 *
 *  - `POF_OPERATOR_TOKEN`, presented as `Authorization: Bearer <token>` or `x-operator-token`, passes from anywhere.
 *  - From this computer without a token configured: any program, unless it is another website (`refuseCrossSite`).
 *  - From this computer with a token configured: the token, or the page token the owner's own page holds (the pages
 *    have no operator token to send).
 *  - From anywhere else: the browser of a device the owner approved, on this app's own origin.
 *
 * Read handlers are not guarded here: the network reads everything, and `src/proxy.ts` refuses a foreign host name.
 *
 * Usage:
 *   const denied = requireOperator(req);
 *   if (denied) return denied;
 */
export function requireOperator(req: HeaderBearing): Refusal {
  const h = req.headers;
  const token = process.env.POF_OPERATOR_TOKEN;
  const presented = token ? readBearer(req) ?? h.get('x-operator-token') : null;
  if (token && presented !== null && tokensEqual(presented, token)) return null;
  if (!isThisComputer(h)) {
    if (awayButApproved(h)) return null;
    return apiError(`${DEVICE_LOOK_ONLY} A tool on another machine needs POF_OPERATOR_TOKEN.`, token && presented !== null ? 401 : 403);
  }
  if (!token) return refuseCrossSite(req);
  const page = verifyGateToken(h.get(STATUS_GATE_HEADER)) || verifyGateToken(h.get(VOICE_GATE_HEADER));
  if (page && !refuseCrossSite(req)) return null;
  return apiError('Unauthorized: a valid operator token is required for this endpoint', 401);
}

/**
 * Not another website: refused is a request sent to a name this machine is not known by (a page that points its own DNS
 * name here has a matching `Origin` and `Host`), or one whose `Origin` is not that `Host`. It says nothing about who
 * calls: a program writes what headers it likes. Alone it guards only what anybody on the network may do.
 */
export function refuseCrossSite(req: HeaderBearing): Refusal {
  const unknownHost = unknownHostReason(req);
  if (unknownHost) return apiError(unknownHost, 403);
  const origin = req.headers.get('origin');
  if (origin && !isSameOrigin(origin, req)) {
    return apiError('Forbidden: cross-origin request to a privileged endpoint', 403);
  }
  return null;
}

/** Constant-time token compare: a length mismatch is rejected up front (lengths are not secret). */
function tokensEqual(presented: string, token: string): boolean {
  const a = Buffer.from(presented);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readBearer(req: HeaderBearing): string | null {
  const h = req.headers.get('authorization');
  if (!h) return null;
  const m = /^Bearer\s+(.+)$/i.exec(h.trim());
  return m ? m[1] : null;
}

function isSameOrigin(origin: string, req: HeaderBearing): boolean {
  const host = req.headers.get('host');
  if (!host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
