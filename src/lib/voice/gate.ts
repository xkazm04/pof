/**
 * The human gate (lane pof-voice): a take verdict and a voice cast are set ONLY from the Voice room page.
 *
 * Enforcement, in three layers:
 *  1. **No headless surface.** `voice.mjs` has no approve/reject/cast command and pof-mcp exposes no voice
 *     tool; the verdict and cast routes are the only writers (`setVerdict`, `castVoice`).
 *  2. **A page-held token.** Those routes require `x-voice-gate: <token>`, an HMAC over an expiry signed with
 *     a secret born in THIS server process (never written to disk, gone on restart). `GET .../voice/gate`
 *     mints one only for a browser fetch: `Sec-Fetch-Site: same-origin` + `Sec-Fetch-Mode: cors|same-origin`,
 *     headers a browser sets itself and Node's `fetch` (the CLI) never sends. The room fetches it on render
 *     and re-fetches before it expires (`GATE_TTL_MS`).
 *  3. **The click.** The room sends the verdict only from the Approve/Reject (or Cast) button handler, with the
 *     note the owner typed; the route also checks the browser fetch metadata on the write itself.
 *
 * From another machine layer 2 is the credential of a device the owner approved (`@/lib/devices/access`) on this app's
 * own origin: fetch metadata proves nothing there, and a phone on plain http sends none.
 *
 * Honest limit: a local process that deliberately forges browser headers can pass layer 2. The gate stops the
 * CLI, the agent's tools and any accidental scripted path (tested: they are refused 403); it is not a defence
 * against an adversarial process on the owner's machine, and the `/gta --voice` skill forbids that path.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { awayButApproved, lookOnly } from '@/lib/devices/access';
import { unknownHostReason } from '@/lib/devices/hostName';
import { isThisComputer } from '@/lib/devices/peer';
import { DEVICE_LOOK_ONLY } from '@/lib/devices/wire';
import { VOICE_GATE_HEADER, VOICE_GATE_TTL_MS } from '@/lib/voice/gateHeader';

export const GATE_HEADER = VOICE_GATE_HEADER;
/** A page token lives 10 minutes; the room refreshes it at half-life. */
export const GATE_TTL_MS = VOICE_GATE_TTL_MS;

// One secret per server PROCESS, not per module instance: the dev server can evaluate this module more than once
// (one copy per route bundle after a hot reload), and a token minted by one gate route must verify in another.
const gateGlobal = globalThis as typeof globalThis & { __pofGateSecret?: Buffer };
const SECRET = (gateGlobal.__pofGateSecret ??= randomBytes(32));

type Headers = { get(name: string): string | null };

const sign = (payload: string): string => createHmac('sha256', SECRET).update(payload).digest('base64url');

/**
 * True only for the owner's own page, at a name of this machine: on this computer one a browser fetched with on this
 * origin, elsewhere one on a device the owner approved.
 */
export function isBrowserFetch(h: Headers): boolean {
  if (unknownHostReason({ headers: h })) return false;
  const mode = h.get('sec-fetch-mode');
  const fetched = h.get('sec-fetch-site') === 'same-origin' && (mode === 'cors' || mode === 'same-origin');
  return (fetched && isThisComputer(h)) || awayButApproved(h);
}

/** What a caller that is not the owner's page is told: another device how to get in, anything here `local`. */
export const notThePage = (h: Headers, local: string): string => (lookOnly(h) ? DEVICE_LOOK_ONLY : local);

export function mintGateToken(now = Date.now()): { token: string; expiresAt: number } {
  const expiresAt = now + GATE_TTL_MS;
  const payload = `voice-gate.${expiresAt}`;
  return { token: `${payload}.${sign(payload)}`, expiresAt };
}

export function verifyGateToken(token: string | null, now = Date.now()): boolean {
  if (!token) return false;
  const i = token.lastIndexOf('.');
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const mac = Buffer.from(token.slice(i + 1));
  const want = Buffer.from(sign(payload));
  if (mac.length !== want.length || !timingSafeEqual(mac, want)) return false;
  const expiresAt = Number(payload.split('.')[1]);
  return Number.isFinite(expiresAt) && expiresAt > now;
}

/** `null` = the request may set a verdict/cast; otherwise the refusal reason (sent as a 403). */
export function gateRefusal(h: Headers, now = Date.now()): string | null {
  if (!isBrowserFetch(h)) {
    return notThePage(h, 'Human gate: verdicts and casting are set only by a click in the PoF Voice room. '
      + 'This request did not come from the room page (no browser fetch metadata), so nothing was changed.');
  }
  if (!verifyGateToken(h.get(GATE_HEADER), now)) {
    return 'Human gate: the Voice room token is missing or expired. Reload the Voice room and click again.';
  }
  return null;
}
