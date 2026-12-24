/**
 * The open questions "may this device answer?". Held in memory: a question is worth minutes, and a restart forgets it.
 * A question is not a grant. The device names it with a nonce only it knows; the owner sees a code both screens show.
 */
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { UI_TIMEOUTS } from '@/lib/constants';
import { err, ok, type Result } from '@/types/result';
import type { DeviceAsked, DeviceClaim, DeviceRequest } from './wire';
import { DEVICE_CAP, listDevices } from './devicesDb';

/** Waiting questions at once: a flood must not bury the owner. New ones are refused; a waiting one is never pushed out. */
export const OPEN_REQUEST_CAP = 5;
/** Every question kept, answered ones included. */
const KEPT_CAP = 30;
const NONCE = /^[A-Za-z0-9_-]{32,128}$/;

interface Pending { id: string; nonce: Buffer; code: string; name: string; expiresAt: number; state: 'waiting' | 'allowed' | 'refused' }

// One list per server process: each route bundle may evaluate this module again.
const held = globalThis as typeof globalThis & { __poofDeviceRequests?: Pending[] };

const digest = (nonce: string): Buffer => createHash('sha256').update(nonce).digest();

/** The questions that have not lapsed. */
function open(now: number): Pending[] {
  held.__poofDeviceRequests = (held.__poofDeviceRequests ?? []).filter((r) => r.expiresAt > now);
  return held.__poofDeviceRequests;
}

function find(nonce: string, now: number): Pending | undefined {
  const want = digest(nonce);
  let found: Pending | undefined;
  for (const r of open(now)) if (timingSafeEqual(r.nonce, want)) found = r;
  return found;
}

/** What the device says it is: one short line, nothing that could redraw the owner's page. */
export function plainDeviceName(v: unknown): string {
  const line = typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, 60) : '';
  return line || 'A device with no name';
}

export function askToUse(nonce: unknown, name: unknown, now = Date.now()): Result<DeviceAsked, string> {
  if (typeof nonce !== 'string' || !NONCE.test(nonce)) return err('nonce must be 32 to 128 random letters and digits');
  const again = find(nonce, now);
  // Asking twice is one question; an answered one stays answered.
  if (again) return ok({ code: again.code, expiresAt: again.expiresAt });
  const all = open(now);
  if (all.filter((r) => r.state === 'waiting').length >= OPEN_REQUEST_CAP || all.length >= KEPT_CAP) {
    return err('Too many devices are asking already. Try again in a few minutes.');
  }
  let code: string;
  do code = String(randomInt(0, 1_000_000)).padStart(6, '0'); while (all.some((r) => r.code === code));
  const r: Pending = { id: randomUUID(), nonce: digest(nonce), code, name: plainDeviceName(name), expiresAt: now + UI_TIMEOUTS.deviceRequestLife, state: 'waiting' };
  all.push(r);
  return ok({ code: r.code, expiresAt: r.expiresAt });
}

export const waitingRequests = (now = Date.now()): DeviceRequest[] =>
  open(now).filter((r) => r.state === 'waiting').map((r) => ({ id: r.id, code: r.code, name: r.name, expiresAt: r.expiresAt }));

/** The owner's answer, once. */
export function answerRequest(id: string, allow: boolean, now = Date.now()): Result<null, string> {
  const r = open(now).find((x) => x.id === id && x.state === 'waiting');
  if (!r) return err('That device is not asking any more.');
  if (allow) {
    const taken = listDevices(now).length + open(now).filter((x) => x.state === 'allowed').length;
    if (taken >= DEVICE_CAP) return err(`Poof keeps ${DEVICE_CAP} devices. Remove one in "This Poof" and allow this one again.`);
    r.expiresAt = Math.max(r.expiresAt, now + UI_TIMEOUTS.deviceClaimWindow);
  }
  r.state = allow ? 'allowed' : 'refused';
  return ok(null);
}

/** What the asking device hears. An `allowed` question is used up by this call: the caller mints the credential. */
export function claimRequest(nonce: unknown, now = Date.now()): DeviceClaim & { name?: string } {
  const r = typeof nonce === 'string' && NONCE.test(nonce) ? find(nonce, now) : undefined;
  if (!r) return { state: 'gone' };
  if (r.state !== 'allowed') return { state: r.state };
  held.__poofDeviceRequests = open(now).filter((x) => x !== r);
  return { state: 'allowed', name: r.name };
}
