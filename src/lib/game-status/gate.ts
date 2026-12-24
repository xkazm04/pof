/**
 * The Floor Plan's human gate: an owner action (`POST .../status/actions`) is accepted only from a browser page that
 * holds a page token. It reuses the Voice room's gate primitives (`@/lib/voice/gate`: same-origin fetch metadata +
 * an HMAC token born in this server process) under its own header, so the agent's tools and the CLI are refused.
 * The same honest limit applies: a local process that forges browser headers AND holds a minted token can pass.
 * From another machine the page is one on an approved device (`docs/architecture/devices.md`).
 */
import { isBrowserFetch, notThePage, verifyGateToken } from '@/lib/voice/gate';
import { STATUS_GATE_HEADER } from './gateHeader';

export { STATUS_GATE_HEADER };

type Headers = { get(name: string): string | null };

/** `null` = the request may record an owner action; otherwise the refusal reason (sent as a 403). */
export function statusGateRefusal(h: Headers, now = Date.now()): string | null {
  if (!isBrowserFetch(h)) {
    return notThePage(h, 'Human gate: owner actions are recorded only from a click on the Floor Plan page. '
      + 'This request did not come from the page (no browser fetch metadata), so nothing was changed.');
  }
  if (!verifyGateToken(h.get(STATUS_GATE_HEADER), now)) {
    return 'Human gate: the Floor Plan page token is missing or expired. Reload the page and click again.';
  }
  return null;
}
