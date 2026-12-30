/**
 * The door of Poof. It stands before every API route, and before the pages the server fills with a game's own words.
 *
 * - The address must be a name of this machine (`@/lib/devices/hostName`), so a web page cannot read Poof through a DNS
 *   name it points here.
 * - The caller must be this computer, a device the owner let in, or a tool with the operator token (`mayRead`). The port
 *   answers the whole network, and a game that is not out yet is nobody else's to read. Only the three calls a device
 *   asks to be let in with are open.
 *
 * Writes ask again in their own guards.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { mayRead } from '@/lib/api-auth';
import { unknownHostReason } from '@/lib/devices/hostName';
import { cameTooEarly } from '@/lib/devices/peer';
import { DEVICE_NOT_ALLOWED, TOOL_NEEDS_TOKEN } from '@/lib/devices/wire';

/** What a device that was not let in needs to ask, and nothing more. */
const ASKING: ReadonlySet<string> = new Set(['/api/devices/me', '/api/devices/request', '/api/devices/claim']);

export function proxy(request: NextRequest): NextResponse {
  const refused = unknownHostReason(request);
  if (refused) return NextResponse.json({ success: false, error: refused }, { status: 403 });
  // A page that was open while Poof started: a browser and `fetch` ask the same again by themselves.
  if (cameTooEarly(request.headers)) return NextResponse.redirect(request.url, 307);
  const { pathname } = request.nextUrl;
  if (ASKING.has(pathname) || mayRead(request)) return NextResponse.next();
  if (pathname.startsWith('/api/')) return NextResponse.json({ success: false, error: `${DEVICE_NOT_ALLOWED} ${TOOL_NEEDS_TOKEN}` }, { status: 403 });
  // A page: the Floor Plan is where a device asks. It keeps the game, so that one opens once the device is let in.
  const plan = new URL('/', request.url), game = request.nextUrl.searchParams.get('g');
  if (game) plan.searchParams.set('g', game);
  return NextResponse.redirect(plan);
}

/** `/` holds nothing of a game (it is read in the browser). A page the server fills is named here; a test reads every page. */
export const config = { matcher: ['/api/:path*', '/voice', '/series/[id]', '/series', '/art'] };
