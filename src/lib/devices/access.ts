/**
 * Who is calling, for the guards. The computer Poof runs on is told by the socket (`./peer`); another device is told
 * by the credential the owner approved, and nothing else it writes about itself counts.
 */
import { DEVICE_CAP, deviceBySecret } from './devicesDb';
import { unknownHostReason } from './hostName';
import { isThisComputer } from './peer';
import type { ApprovedDevice } from './wire';

export const DEVICE_COOKIE = 'poof_device';
/** The browser's longest; the server ends an unused credential sooner (`deviceIdleExpiry`). */
const COOKIE_SECONDS = 400 * 24 * 60 * 60;

type Headers = { get(name: string): string | null };

/** The approved device a request's cookie belongs to, or null. */
export function approvedDevice(h: Headers): ApprovedDevice | null {
  const pairs = (h.get('cookie') ?? '').split(';').map((p) => p.trim().split('='));
  // A device holds one credential; a header with many is not a browser's, and only a few are looked at.
  for (const [name, value] of pairs.filter(([n]) => n === DEVICE_COOKIE).slice(0, DEVICE_CAP)) {
    const device = name && value ? deviceBySecret(value) : null;
    if (device) return device;
  }
  return null;
}

/**
 * Not another website. A browser names its page in `Origin` on every write (and `Sec-Fetch-Site` over https); a GET
 * over plain http names nothing, and there the SameSite cookie and the lack of CORS keep a foreign page out.
 */
export function sameOriginRequest(h: Headers): boolean {
  if (unknownHostReason({ headers: h })) return false;
  const site = h.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin') return false;
  const origin = h.get('origin');
  if (origin === null) return true;
  return URL.canParse(origin) && new URL(origin).host === h.get('host');
}

/** Another device whose credential and request are both good. */
export const awayButApproved = (h: Headers): boolean => sameOriginRequest(h) && approvedDevice(h) !== null;

/** Another device that was not approved: what it is told differs from what a local script is told. */
export const lookOnly = (h: Headers): boolean => !isThisComputer(h) && approvedDevice(h) === null;

export function deviceCookie(secret: string, https: boolean): string {
  return `${DEVICE_COOKIE}=${secret}; Path=/; Max-Age=${COOKIE_SECONDS}; HttpOnly; SameSite=Strict${https ? '; Secure' : ''}`;
}
