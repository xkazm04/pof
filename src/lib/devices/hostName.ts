/**
 * Which addresses a request may be sent to. A web page can point its own DNS name at this machine and then read it as
 * its own origin, so the `Host` must be a name this machine is known by. It asks nothing but the request and
 * the environment, and `src/proxy.ts` asks it first. What the proxy asks next (`mayRead`) does load the database code; the
 * database is opened there only for a request from another machine that carries a device's cookie.
 */
import { isIP } from 'node:net';
import { hostname } from 'node:os';
import { domainToASCII } from 'node:url';

type HeaderBearing = { headers: { get(name: string): string | null } };

/**
 * Why the address this request was sent to is refused, or null when it is a name of this machine:
 * localhost and names under it, an IP address, the machine's own name (with or without `.local`), or a
 * name listed in `POF_ALLOWED_HOSTS` (comma separated). A request without a `Host` was sent by no browser.
 */
export function unknownHostReason(req: HeaderBearing): string | null {
  const host = req.headers.get('host');
  if (host === null) return null;
  const url = `http://${host}`;
  const name = URL.canParse(url) ? new URL(url).hostname.replace(/\.$/, '') : '';
  if (name && (name === 'localhost' || name.endsWith('.localhost') || isIP(name.replace(/^\[|\]$/g, '')) !== 0)) return null;
  const own = plainName(hostname()).replace(/\.local$/, '');
  const listed = (process.env.POF_ALLOWED_HOSTS ?? '').split(',').map(plainName).filter(Boolean);
  if (name && ((own && (name === own || name === `${own}.local`)) || listed.includes(name))) return null;
  return `Forbidden: "${name || host}" is not a known name of this machine. Open the app at localhost, or add the name to POF_ALLOWED_HOSTS and restart it.`;
}

function plainName(name: string): string {
  const bare = name.trim();
  // Only names belong in the allowlist. IDNA conversion alone can stop at a URL delimiter.
  if (/[\s/%\\?#@:]/u.test(bare)) return '';
  return domainToASCII(bare).replace(/\.$/, '');
}
